import { attachStrain, workoutsBetween } from "./whoop";
import { sql } from "./db";
import { sportToKind, type Kind } from "./sports";
import { parsePlan } from "@/lib/plan";
import { plannedKm } from "@/lib/running";
import { mainSets } from "@/lib/sets";
import { uid } from "./user";

/** `drop`: a drop set, done straight after the set before it at a lighter weight (see lib/sets.ts). */
export type SetEntry = { weight: number | null; reps: number | null; drop?: boolean };
export type Exercise = { name: string; sets: SetEntry[]; note?: string };

export type Activity = {
  id: string;
  /** strava = synced; manual = logged lifts; plan = a WOD from the schedule counted as cardio; whoop = a WOD logged in WHOOP. */
  source: "strava" | "manual" | "plan" | "whoop";
  kind: Kind;
  day: string;
  name: string;
  sport: string;
  distance_m: number;
  moving_s: number;
  elevation_m: number;
  avg_hr: number | null;
  exercises?: Exercise[];
  notes?: string;
  plannedId?: number | null;
  /** Strava start time (seconds), for matching WHOOP workouts. */
  start?: number;
  /** WHOOP strain (0-21) of the matching WHOOP workout, if any. */
  strain?: number | null;
  /** The matching WHOOP workout, for its heart-rate page. */
  whoopId?: string;
};

export type Planned = { id: number; day: string; kind: Kind; title: string; notes: string; place?: string | null };

export async function activitiesBetween(from: string, to: string): Promise<Activity[]> {
  const cardio = await sql(
    "SELECT * FROM activities WHERE day >= $1 AND day <= $2 AND user_id = $3 ORDER BY start_epoch DESC",
    [from, to, await uid()],
  );
  const lifts = await sql(
    "SELECT * FROM strength_sessions WHERE day >= $1 AND day <= $2 AND user_id = $3 ORDER BY day DESC, id DESC",
    [from, to, await uid()],
  );
  const a: Activity[] = cardio.map((r) => ({
    id: `s${r.id}`,
    source: "strava",
    kind: sportToKind(r.sport),
    day: r.day,
    name: r.name,
    sport: r.sport,
    distance_m: Number(r.distance_m),
    moving_s: Number(r.moving_s),
    elevation_m: Number(r.elevation_m),
    avg_hr: r.avg_hr == null ? null : Number(r.avg_hr),
    start: Number(r.start_epoch),
  }));
  const b: Activity[] = lifts.map((r) => ({
    id: `m${r.id}`,
    source: "manual",
    kind: "strength",
    day: r.day,
    name: r.title,
    sport: "Strength",
    distance_m: 0,
    moving_s: 0,
    elevation_m: 0,
    avg_hr: null,
    exercises: typeof r.exercises === "string" ? JSON.parse(r.exercises) : r.exercises,
    notes: r.notes,
    plannedId: r.planned_id ?? null,
  }));
  const all = [...a, ...b].sort((x, y) => (x.day < y.day ? 1 : x.day > y.day ? -1 : 0));
  return attachStrain(all, await workoutsBetween(from, to).catch(() => []));
}

export async function plannedBetween(from: string, to: string): Promise<Planned[]> {
  const rows = await sql("SELECT * FROM planned WHERE day >= $1 AND day <= $2 AND user_id = $3 ORDER BY day, id", [from, to, await uid()]);
  return rows as Planned[];
}

/** Cardio minutes a WOD counts for when there's no watch recording of it. */
export const WOD_MINUTES = 15;

/**
 * WODs put in the schedule count as 15 min of cardio (and as done) once their day arrives,
 * unless a watch workout (Strava WOD/Workout) was recorded that day, which is used instead.
 * A WOD-style workout logged in WHOOP that day takes the planned WOD's name and counts with its real time.
 */
export function withWods(acts: Activity[], planned: Planned[], today: string): Activity[] {
  const out = acts.map((a) => ({ ...a }));
  const extra: Activity[] = [];
  for (const p of planned) {
    if (p.kind !== "wod" || p.day > today) continue;
    if (out.some((a) => a.source === "strava" && a.day === p.day && (a.kind === "wod" || a.kind === "other"))) continue;
    const w = out.find((a) => a.source === "whoop" && a.day === p.day && a.plannedId == null);
    if (w) {
      w.plannedId = p.id;
      w.name = p.title;
      continue;
    }
    extra.push({
      id: `w${p.id}`,
      source: "plan",
      kind: "wod",
      day: p.day,
      name: p.title,
      sport: "WOD",
      distance_m: 0,
      moving_s: WOD_MINUTES * 60,
      elevation_m: 0,
      avg_hr: null,
    });
  }
  return [...out, ...extra].sort((x, y) => (x.day < y.day ? 1 : x.day > y.day ? -1 : 0));
}

export type Status = "full" | "partial" | "none";
export type Completion = { pct: number; status: Status };

/** Minutes written in a plan, e.g. "Zone 2, 90 min" or "1h 15m". */
function plannedMinutes(text: string): number | null {
  const h = text.match(/(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?\b\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?\b)?/i);
  if (h) return Number(h[1]) * 60 + Number(h[2] ?? 0);
  const all = [...text.matchAll(/(\d+)\s*min(?:ute)?s?\b/gi)].map((m) => Number(m[1]));
  return all.length ? Math.max(...all) : null;
}

/**
 * How much of a planned session was done (0–1), and the colour it gets:
 * full = 80%+ (green tick), partial = some (orange), none = nothing yet (red once the day has passed).
 * Strength: logged sets ÷ planned sets. Run/ride/swim: km (or minutes) ÷ planned. Others: anything that day.
 */
export function completion(p: Planned, acts: Activity[]): Completion {
  let pct = 0;
  if (p.kind === "strength") {
    const log =
      acts.find((a) => a.source === "manual" && a.plannedId === p.id) ??
      acts.find((a) => a.source === "manual" && a.day === p.day && !a.plannedId);
    const done = (log?.exercises ?? []).reduce((t, e) => t + mainSets(e.sets).length, 0);
    const planned = parsePlan(p.notes).reduce((t, e) => t + e.sets, 0);
    if (done) pct = planned ? done / planned : 1;
    // Lifting recorded on a watch but not logged here: something was done, amount unknown.
    else if (acts.some((a) => a.source === "strava" && a.day === p.day && a.kind === "strength")) pct = 0.5;
  } else if (p.kind === "run" || p.kind === "ride" || p.kind === "swim") {
    const same = acts.filter((a) => a.source === "strava" && a.day === p.day && a.kind === p.kind);
    if (same.length) {
      const kmPlan = plannedKm(p.title, p.notes);
      const minPlan = plannedMinutes(`${p.title}\n${p.notes}`);
      pct = kmPlan
        ? same.reduce((t, a) => t + a.distance_m, 0) / 1000 / kmPlan
        : minPlan
          ? same.reduce((t, a) => t + a.moving_s, 0) / 60 / minPlan
          : 1;
    }
  } else if (
    acts.some((a) => a.day === p.day && (a.kind === p.kind || p.kind === "other" || (p.kind === "wod" && a.kind === "other")))
  ) {
    pct = 1;
  }
  pct = Math.min(pct, 1);
  return { pct, status: pct >= 0.8 ? "full" : pct > 0 ? "partial" : "none" };
}

export function tonnage(ex: Exercise[] = []): number {
  return ex.reduce(
    (t, e) => t + e.sets.reduce((s, x) => s + (x.weight ?? 0) * (x.reps ?? 0), 0),
    0,
  );
}

export async function exerciseNames(): Promise<string[]> {
  const rows = await sql(
    "SELECT DISTINCT e->>'name' AS name FROM strength_sessions, jsonb_array_elements(exercises) e WHERE user_id = $1 ORDER BY 1",
    [await uid()],
  );
  return rows.map((r) => r.name).filter(Boolean);
}

/** The most recent sets logged for each exercise, for "last time" hints. */
export async function lastSets(): Promise<Record<string, { day: string; sets: SetEntry[]; note?: string }>> {
  const rows = await sql("SELECT day, exercises FROM strength_sessions WHERE user_id = $1 ORDER BY day DESC, id DESC LIMIT 60", [await uid()]);
  const out: Record<string, { day: string; sets: SetEntry[]; note?: string }> = {};
  for (const r of rows) {
    const ex: Exercise[] = typeof r.exercises === "string" ? JSON.parse(r.exercises) : r.exercises;
    for (const e of ex) {
      const k = e.name.trim().toLowerCase();
      if (k && !out[k] && e.sets?.length) out[k] = { day: r.day, sets: e.sets, note: e.note || undefined };
    }
  }
  return out;
}
