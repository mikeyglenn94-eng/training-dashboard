/**
 * The Claude connector: a small MCP server (JSON-RPC over Streamable HTTP, stateless, JSON responses)
 * so a person's own Claude app can read and change their training. Served at /api/mcp (see route.ts).
 */
import { mainSets } from "./sets";
import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { myName, uid } from "@/lib/user";
import { activitiesBetween, completion, plannedBetween, withWods } from "@/lib/data";
import { addDays, isDay, today, weekStart } from "@/lib/dates";
import { KINDS } from "@/lib/sports";
import { cleanExercises } from "@/lib/clean";
import { bodySeries, bodySummary, r1 } from "@/lib/body";
import { whoopDays, whoopSummary } from "@/lib/whoop";
import { boardActuals, currentBoard, endDay, weekOf } from "@/lib/board";
import { cellLabel } from "@/lib/board-core";

const KIND_IDS = KINDS.map((k) => k.id);
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

export const instructions = (name: string) => `This is ${name}'s training app (runs from Strava if connected, lifting logged by hand, a weekly schedule, often set by a coach).
Dates are YYYY-MM-DD, weeks run Monday to Sunday, time zone Europe/London.
When loading a coach's plan: one session per add_sessions entry; kind is one of ${KIND_IDS.join(", ")}.
Write strength lines one per line as "Exercise sets x reps" (e.g. "Bench press 4 x 6-8") or pyramids "Exercise 10/8/6/4", and "Superset: A / B 3 x 12"; leave weights out unless asked. Keep run paces in the text (e.g. "2 km at 5:15/km") and distances as "8km" so the app can compare against Strava.
Before changing or deleting sessions, read them with get_schedule and confirm with ${name} if anything is ambiguous.`;

type Tool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
  run: (args: Record<string, unknown>) => Promise<unknown>;
};

const sessionShape = {
  type: "object",
  properties: {
    day: { type: "string", description: "YYYY-MM-DD" },
    kind: { type: "string", enum: KIND_IDS },
    title: { type: "string", description: 'Short name, e.g. "Upper Push" or "Easy 8km"' },
    notes: { type: "string", description: "Details, one item per line (exercises, paces, distances)" },
  },
};

const str = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const ids = (v: unknown) => (Array.isArray(v) ? v : [v]).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 200);
const changed = () => revalidatePath("/", "layout");

export const TOOLS: Tool[] = [
  {
    name: "get_schedule",
    description:
      "Planned sessions between two dates (default: this week) with how much of each was done, plus what was actually done: Strava activities and logged lifting sessions with their sets.",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "YYYY-MM-DD, default Monday this week" },
        to: { type: "string", description: "YYYY-MM-DD, default Sunday this week" },
      },
    },
    annotations: { readOnlyHint: true },
    async run(a) {
      const from = isDay(a.from) ? a.from : weekStart(today());
      const to = isDay(a.to) ? a.to : addDays(from, 6);
      if (to < from || to > addDays(from, 93)) throw new Error("Pick a range of up to about 3 months, with from before to.");
      const [planned, synced] = await Promise.all([plannedBetween(from, to), activitiesBetween(from, to)]);
      const acts = withWods(synced, planned, today());
      return {
        today: today(),
        from,
        to,
        planned: planned.map((p) => {
          const c = completion(p, acts);
          return { id: p.id, day: p.day, kind: p.kind, title: p.title, notes: p.notes, done: `${Math.round(c.pct * 100)}%`, status: c.status };
        }),
        done: acts
          .filter((x) => x.source !== "plan")
          .map((x) =>
            x.source === "manual"
              ? { day: x.day, type: "lifting log", title: x.name, planned_id: x.plannedId ?? null, notes: x.notes || undefined, exercises: x.exercises, whoop_strain: x.strain ?? undefined }
              : {
                  day: x.day,
                  type: x.sport,
                  name: x.name,
                  km: x.distance_m ? Math.round(x.distance_m / 100) / 10 : undefined,
                  minutes: Math.round(x.moving_s / 60),
                  avg_hr: x.avg_hr ?? undefined,
                  whoop_strain: x.strain ?? undefined,
                },
          ),
      };
    },
  },
  {
    name: "add_sessions",
    description: "Add planned sessions to the schedule, e.g. a week from the coach. Returns the new ids.",
    inputSchema: {
      type: "object",
      properties: { sessions: { type: "array", items: { ...sessionShape, required: ["day", "kind", "title"] } } },
      required: ["sessions"],
    },
    async run(a) {
      const list = Array.isArray(a.sessions) ? (a.sessions as Record<string, unknown>[]).slice(0, 60) : [];
      const bad = list.find((s) => !isDay(s.day) || !KIND_IDS.includes(s.kind as never));
      if (!list.length || bad) throw new Error(`Each session needs a day (YYYY-MM-DD) and a kind (${KIND_IDS.join(", ")}).`);
      const added = [];
      for (const s of list) {
        const [row] = await sql("INSERT INTO planned (day, kind, title, notes, user_id) VALUES ($1,$2,$3,$4,$5) RETURNING id", [
          s.day, s.kind, str(s.title) || "Session", str(s.notes, 4000), await uid(),
        ]);
        added.push({ id: row.id, day: s.day, title: str(s.title) });
      }
      changed();
      return { added };
    },
  },
  {
    name: "update_session",
    description: "Change a planned session: move it to another day, or change its kind, title or notes. Only the fields given are changed.",
    inputSchema: { type: "object", properties: { id: { type: "integer" }, ...sessionShape.properties }, required: ["id"] },
    async run(a) {
      const [p] = await sql("SELECT * FROM planned WHERE id = $1 AND user_id = $2", [Number(a.id), await uid()]);
      if (!p) throw new Error(`No planned session with id ${a.id}.`);
      if (a.day !== undefined && !isDay(a.day)) throw new Error("day must be YYYY-MM-DD.");
      if (a.kind !== undefined && !KIND_IDS.includes(a.kind as never)) throw new Error(`kind must be one of ${KIND_IDS.join(", ")}.`);
      const next = {
        day: (a.day as string) ?? p.day,
        kind: (a.kind as string) ?? p.kind,
        title: a.title !== undefined ? str(a.title) || p.title : p.title,
        notes: a.notes !== undefined ? str(a.notes, 4000) : p.notes,
      };
      await sql("UPDATE planned SET day=$1, kind=$2, title=$3, notes=$4 WHERE id=$5 AND user_id=$6", [next.day, next.kind, next.title, next.notes, p.id, await uid()]);
      // A logged lifting session moves with its plan.
      if (next.day !== p.day) await sql("UPDATE strength_sessions SET day = $1 WHERE planned_id = $2 AND user_id = $3", [next.day, p.id, await uid()]);
      changed();
      return { updated: { id: p.id, ...next } };
    },
  },
  {
    name: "delete_sessions",
    description: "Delete planned sessions by id. Anything already logged for them is kept.",
    inputSchema: { type: "object", properties: { ids: { type: "array", items: { type: "integer" } } }, required: ["ids"] },
    annotations: { destructiveHint: true },
    async run(a) {
      const list = ids(a.ids);
      if (!list.length) throw new Error("Give at least one id.");
      const rows = await sql("DELETE FROM planned WHERE id = ANY($1) AND user_id = $2 RETURNING id, day, title", [list, await uid()]);
      changed();
      return { deleted: rows };
    },
  },
  {
    name: "log_lifting",
    description:
      "Save the sets done in a lifting session. Give planned_id to log against a planned strength session (this replaces what was logged for it), or a day and title for an unplanned one. Weights in kg; reps as numbers; leave weight empty for bodyweight.",
    inputSchema: {
      type: "object",
      properties: {
        planned_id: { type: "integer" },
        day: { type: "string", description: "YYYY-MM-DD (needed without planned_id)" },
        title: { type: "string" },
        notes: { type: "string" },
        exercises: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              note: { type: "string", description: "Optional note on this exercise, e.g. how it felt" },
              sets: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    weight: { type: ["number", "null"] },
                    reps: { type: ["number", "null"] },
                    drop: { type: "boolean", description: "true if this is a drop set: done straight after the set before it at a lighter weight" },
                  },
                },
              },
            },
            required: ["name", "sets"],
          },
        },
      },
      required: ["exercises"],
    },
    async run(a) {
      const exercises = cleanExercises(a.exercises);
      if (!exercises.length) throw new Error("No sets to save: each exercise needs a name and at least one set with weight or reps.");
      let day = a.day as string;
      let title = str(a.title);
      const plannedId = Number(a.planned_id) || null;
      if (plannedId) {
        const [p] = await sql("SELECT * FROM planned WHERE id = $1 AND user_id = $2", [plannedId, await uid()]);
        if (!p) throw new Error(`No planned session with id ${plannedId}.`);
        if (p.kind !== "strength") throw new Error(`Session ${plannedId} is a ${p.kind}, not a strength session.`);
        day = p.day;
        title = title || p.title;
      }
      if (!isDay(day)) throw new Error("Give planned_id, or a day (YYYY-MM-DD).");
      const notes = str(a.notes, 2000);
      const [existing] = plannedId
        ? await sql("SELECT id FROM strength_sessions WHERE planned_id = $1 AND user_id = $2 ORDER BY id DESC LIMIT 1", [plannedId, await uid()])
        : [];
      if (existing) {
        await sql("UPDATE strength_sessions SET day=$1, title=$2, notes=$3, exercises=$4 WHERE id=$5 AND user_id=$6", [
          day, title || "Strength", notes, exercises, existing.id, await uid(),
        ]);
      } else {
        await sql("INSERT INTO strength_sessions (day, title, notes, exercises, planned_id, user_id) VALUES ($1,$2,$3,$4,$5,$6)", [
          day, title || "Strength", notes, exercises, plannedId, await uid(),
        ]);
      }
      changed();
      return { saved: { day, title: title || "Strength", planned_id: plannedId, sets: exercises.reduce((t, e) => t + mainSets(e.sets).length, 0) } };
    },
  },
  {
    name: "get_lift_history",
    description: "Recent logged sets for one exercise (newest first), e.g. to suggest next week's weights.",
    inputSchema: {
      type: "object",
      properties: { exercise: { type: "string", description: 'e.g. "Bench press"' }, limit: { type: "integer", description: "Sessions, default 8" } },
      required: ["exercise"],
    },
    annotations: { readOnlyHint: true },
    async run(a) {
      const name = str(a.exercise, 80).toLowerCase();
      if (!name) throw new Error("Give an exercise name.");
      const limit = Math.min(Math.max(Number(a.limit) || 8, 1), 30);
      const rows = await sql(
        `SELECT s.day, e->>'name' AS name, e->'sets' AS sets, e->>'note' AS note
           FROM strength_sessions s, jsonb_array_elements(s.exercises) e
          WHERE lower(e->>'name') LIKE $1 AND s.user_id = $3
          ORDER BY s.day DESC, s.id DESC LIMIT $2`,
        [`%${name.replace(/[%_]/g, "")}%`, limit, await uid()],
      );
      return { history: rows.map((r) => ({ day: r.day, exercise: r.name, sets: typeof r.sets === "string" ? JSON.parse(r.sets) : r.sets, note: r.note || undefined })) };
    },
  },
  {
    name: "get_block",
    description:
      "The current strength block (the Block tab): each main lift's rep scheme and target kg for every week, which week is this one, and the heaviest logged sets per week. Use it to write next week's strength sessions with the right progressions.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
    async run() {
      const b = await currentBoard();
      const actual = await boardActuals(b);
      return {
        name: b.name,
        start: b.startDay,
        end: endDay(b),
        weeks: b.weeks,
        this_week: weekOf(b, today()),
        lifts: b.lifts.map((l) => ({
          lift: l.name,
          weeks: l.cells.map((c, i) => ({
            week: i + 1,
            monday: addDays(b.startDay, i * 7),
            plan: cellLabel(c) || undefined,
            logged: actual[l.id]?.[i]?.list?.map((x) => `${x.weight}x${x.reps}`).join(", ") || undefined,
          })),
        })),
      };
    },
  },
  {
    name: "get_body",
    description:
      "Weight and body composition from their Garmin scale: one reading per day (weight kg, body fat %, muscle kg) with a smoothed trend, between two dates (default last 12 weeks), plus a summary of recent change.",
    inputSchema: {
      type: "object",
      properties: { from: { type: "string", description: "YYYY-MM-DD" }, to: { type: "string", description: "YYYY-MM-DD, default today" } },
    },
    annotations: { readOnlyHint: true },
    async run(a) {
      const to = isDay(a.to) ? a.to : today();
      const from = isDay(a.from) ? a.from : addDays(to, -84);
      const series = await bodySeries();
      return {
        summary: bodySummary(series) ?? "No weigh-ins yet.",
        readings: series
          .filter((p) => p.day >= from && p.day <= to)
          .map((p) => ({ day: p.day, kg: p.weight, fat_pct: p.fat, muscle_kg: p.muscle, trend_kg: r1(p.trend), fat_trend_pct: p.fatTrend == null ? null : r1(p.fatTrend) })),
      };
    },
  },
  {
    name: "get_recovery",
    description:
      "WHOOP per day between two dates (default last 14 days): recovery % (green 67+, yellow 34-66, red 33 or less), sleep hours and sleep performance %, that day's strain (0-21), calories burned that day, HRV, resting heart rate, deep and REM sleep and the sleep WHOOP said he needed. A day is the morning he woke up. Strain of single sessions is on get_schedule. Use it to judge readiness before hard sessions.",
    inputSchema: {
      type: "object",
      properties: { from: { type: "string", description: "YYYY-MM-DD" }, to: { type: "string", description: "YYYY-MM-DD, default today" } },
    },
    annotations: { readOnlyHint: true },
    async run(a) {
      const to = isDay(a.to) ? a.to : today();
      const from = isDay(a.from) ? a.from : addDays(to, -13);
      if (to < from || to > addDays(from, 370)) throw new Error("Pick a range of up to a year, with from before to.");
      const days = await whoopDays(from, to);
      if (!days.length) return { note: "No WHOOP data for those dates (WHOOP may not be connected in Settings)." };
      return {
        summary: whoopSummary(days),
        days: days.map((d) => ({
          day: d.day,
          recovery_pct: d.recovery == null ? null : Math.round(d.recovery),
          sleep_h: d.sleep_s == null ? null : r1(d.sleep_s / 3600),
          sleep_performance_pct: d.sleep_perf == null ? null : Math.round(d.sleep_perf),
          strain: d.strain == null ? null : r1(d.strain),
          calories: d.kcal ?? null,
          hrv_ms: d.hrv == null ? null : Math.round(d.hrv),
          resting_hr: d.rhr == null ? null : Math.round(d.rhr),
          deep_h: d.deep_s == null ? null : r1(d.deep_s / 3600),
          rem_h: d.rem_s == null ? null : r1(d.rem_s / 3600),
          sleep_need_h: d.sleep_need_s == null ? null : r1(d.sleep_need_s / 3600),
        })),
      };
    },
  },
];

type RpcRequest = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

/** Handle one JSON-RPC message. Returns null for notifications (no reply). */
export async function handleRpc(msg: RpcRequest): Promise<Record<string, unknown> | null> {
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id ?? null, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });
  if (msg.id === undefined || msg.id === null) return null; // notification, e.g. notifications/initialized

  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return reply({
        protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "training-dashboard", title: "Training app", version: "1.0.0" },
        instructions: instructions(await myName()),
      });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS.map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, annotations })) });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === msg.params?.name);
      if (!tool) return fail(-32602, `Unknown tool: ${String(msg.params?.name)}`);
      try {
        const out = await tool.run((msg.params?.arguments as Record<string, unknown>) ?? {});
        return reply({ content: [{ type: "text", text: JSON.stringify(out, null, 1) }] });
      } catch (e) {
        return reply({ content: [{ type: "text", text: e instanceof Error ? e.message : "Something went wrong." }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${String(msg.method)}`);
  }
}
