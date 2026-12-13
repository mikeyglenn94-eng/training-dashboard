/**
 * The in-app Coach chat: Claude with the signed-in person's training tools (run here, same as the connector)
 * and, when configured, AthleteData's Garmin tools (run by Anthropic through the MCP connector).
 * History is kept in `coach_chats` and only ever appended to (Claude's thinking blocks must be
 * sent back unchanged).
 */
import Anthropic from "@anthropic-ai/sdk";
import { sql } from "@/lib/db";
import { instructions, TOOLS } from "@/lib/mcp";
import { isOwner, myName, uid } from "@/lib/user";
import { label, today } from "@/lib/dates";

type Msg = Anthropic.Beta.BetaMessageParam;
export type CoachEvent =
  | { t: "text"; v: string }
  | { t: "tool"; v: string }
  | { t: "error"; v: string }
  | { t: "changed" }
  | { t: "done" };

const MODEL = "claude-opus-5-5";
const MAX_STEPS = 12;
const GARMIN = "athletedata";

/** Friendly words shown while a tool runs. */
const TOOL_LABELS: Record<string, string> = {
  get_schedule: "Checking your schedule",
  add_sessions: "Adding sessions",
  update_session: "Updating a session",
  delete_sessions: "Deleting sessions",
  log_lifting: "Logging your sets",
  get_lift_history: "Looking up your lifts",
  get_body: "Checking your weight",
  get_recovery: "Checking your recovery",
};

export function coachReady() {
  return !!process.env.ANTHROPIC_API_KEY;
}
/** Garmin in the chat is the owner's own AthleteData account. */
export async function garminReady() {
  return !!(process.env.ATHLETEDATA_MCP_URL && process.env.ATHLETEDATA_TOKEN) && (await isOwner());
}

function systemPrompt(name: string, garmin: boolean) {
  const d = today();
  return `You are ${name}'s training assistant inside their training app. You talk to them on their phone, often at the gym.
Keep replies short and plain: a few sentences or a short list. No tables or headings. Use kg and km.

${instructions(name)}
${garmin ? `You can also reach their Garmin through the ${GARMIN} tools (activities, health data, and sending workouts to their watch). Before sending anything to their watch or deleting anything, say what you're about to do in one line unless they clearly asked for exactly that.` : "Garmin isn't connected in this chat yet; if they ask for watch things, say it needs setting up."}
When you change their schedule or log sets, say briefly what you changed.

Photos: they often send a screenshot or photo of a workout (a CrossFit class whiteboard, a gym app, a coach's message). Read it carefully and put it in the app:
- Split it into parts. Strength pieces (a lift with sets, reps or percentages, e.g. "Back squat 5x3 @ 80%", "Build to a heavy single") go in a strength session. Conditioning pieces (AMRAP, EMOM, for time, rounds, intervals, chippers, named WODs) go in a wod session. Several strength pieces on one day share one strength session; several conditioning pieces share one wod session.
- Strength session notes hold only the lift lines, in the app's format ("Back squat 5 x 3 @ 80%", pyramids "Deadlift 5/3/1/1"), because every line becomes a row in the logger. Leave warm-ups, mobility and cool-downs out of it (mention them in the wod notes if they matter).
- Wod session: a short title (the named WOD, or e.g. "12 min AMRAP"); notes = the workout as written, one item per line (movements, reps, loads as written, time cap), plus their score if shown ("Score: 5 rounds + 7").
- Day: today unless the photo or their message says otherwise ("yesterday", a date on the board). A programme for several days goes on those days.
- First check get_schedule for those days. If a planned session of the same kind is already there, update it instead of adding a duplicate.
- If the photo shows what they actually lifted (weights or reps written down or logged), also save it with log_lifting against the strength session's id. Convert lb to kg (÷ 2.2046, rounded to 0.5) and say you did.
- If something that matters is unreadable or unclear (e.g. which day a past workout was), ask one short question instead of guessing. Otherwise just do it, then list what you added in a few short lines.

Today is ${label(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} (${d}).`;
}

const CHANGES = new Set(["add_sessions", "update_session", "delete_sessions", "log_lifting"]);

/** What the person is looking at in the app, in words, so "this session" makes sense. */
async function describePage(page: string): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(page, "http://app");
  } catch {
    return null;
  }
  const path = url.pathname;
  const planned = path.match(/^\/(session|run)\/(\d+)/);
  if (planned) {
    const [p] = await sql("SELECT id, day, kind, title FROM planned WHERE id = $1 AND user_id = $2", [Number(planned[2]), await uid()]);
    return p ? `the planned ${p.kind} session "${p.title}" (id ${p.id}) on ${label(p.day, { weekday: "long", day: "numeric", month: "short" })} (${p.day})` : null;
  }
  const lift = path.match(/^\/lifts\/(\d+)/);
  if (lift) return `a logged lifting session (log id ${lift[1]})`;
  if (path.startsWith("/schedule")) {
    const view = url.searchParams.get("view") ?? "week";
    const date = url.searchParams.get("date");
    return `the schedule, ${view} view${date ? ` around ${date}` : ""}`;
  }
  if (path.startsWith("/strength")) return "the Block planner (main lifts: rep scheme and target weight for each week of the block, and the heaviest set logged each week)";
  if (path.startsWith("/trends")) {
    const m = url.searchParams.get("m") ?? "overview";
    const what: Record<string, string> = {
      overview: "their goals and the Coach's 4-week review",
      compare: "a chart comparing several trends on one chart (strength, running fitness, km, weight, body fat, recovery, strain, sleep, calories; each line on its own scale)",
      running: "running: race estimates, km per week and running fitness (pace for heart rate)",
      strength: url.searchParams.get("lift") ? `the history of one lift (${url.searchParams.get("lift")})` : "strength: the Block lifts trend and each compound lift's est. 1RM",
      weight: "weight and body fat from their Garmin scale, with strength and running performance",
      recovery: "WHOOP recovery over time",
      strain: "WHOOP day strain over time",
      sleep: "WHOOP hours of sleep over time",
      calories: "WHOOP calories burned per day over time",
    };
    return `the Trends tab, showing ${what[m] ?? m}${url.searchParams.get("p") ? ` (${url.searchParams.get("p")} view)` : ""}`;
  }
  if (path.startsWith("/settings")) return "settings";
  if (path === "/") return `the home screen (${url.searchParams.get("range") === "month" ? "this month" : "this week"})`;
  return null;
}

/** The chat currently shown (the newest one). */
export async function currentChat(): Promise<{ id: number; messages: Msg[] } | null> {
  const [row] = await sql("SELECT id, messages FROM coach_chats WHERE user_id = $1 ORDER BY id DESC LIMIT 1", [await uid()]);
  if (!row) return null;
  return { id: row.id, messages: typeof row.messages === "string" ? JSON.parse(row.messages) : row.messages };
}

export async function newChat() {
  await sql("INSERT INTO coach_chats (messages, user_id) VALUES ($1, $2)", [[], await uid()]);
}

/** Text the person and Claude said, for showing the conversation (tool calls and thinking left out). */
export type Line = { role: "user" | "assistant"; text: string; photos?: number };

export function visible(messages: Msg[]): Line[] {
  const out: Line[] = [];
  for (const m of messages) {
    if (m.role !== "user" && m.role !== "assistant") continue;
    const parts =
      typeof m.content === "string" ? [m.content] : (m.content ?? []).flatMap((b) => (b.type === "text" ? [b.text] : []));
    const text = parts.join("").trim();
    const photos = typeof m.content === "string" ? 0 : (m.content ?? []).filter((b) => b.type === "image").length;
    if (!text && !photos) continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role && !photos) last.text += "\n\n" + text;
    else out.push({ role: m.role as "user" | "assistant", text, ...(photos ? { photos } : {}) });
  }
  return out;
}

/** Send one message from the person and stream Claude's reply (running tools as needed). */
export type Photo = { media_type: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; data: string };

export async function runCoach(text: string, page: string, emit: (e: CoachEvent) => void, photos: Photo[] = []) {
  const client = new Anthropic();
  const [me, name, garmin] = await Promise.all([uid(), myName(), garminReady()]);
  const chat = (await currentChat()) ?? (await newChat(), (await currentChat())!);
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...photos.map((p) => ({ type: "image" as const, source: { type: "base64" as const, media_type: p.media_type, data: p.data } })),
    ...(text ? [{ type: "text" as const, text }] : []),
  ];
  const messages: Msg[] = [...chat.messages, { role: "user", content: photos.length ? content : text }];
  const where = await describePage(page).catch(() => null);
  // Which screen this message was sent from. Kept in the history (tool results count as new user
  // turns, so a one-turn note would vanish mid-answer); later messages carry their own note.
  if (where)
    messages.push({
      role: "system",
      content: `${name} sent the message above while looking at ${where}. Words like "this", "here" or "this session" refer to that.`,
    });
  let changed = false;
  const save = () => sql("UPDATE coach_chats SET messages = $1, updated_at = now() WHERE id = $2 AND user_id = $3", [messages, chat.id, me]);

  const tools: Anthropic.Beta.BetaToolUnion[] = TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.inputSchema as Anthropic.Beta.BetaTool.InputSchema,
  }));
  if (garmin) tools.push({ type: "mcp_toolset", mcp_server_name: GARMIN });

  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      const stream = client.beta.messages.stream({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01", ...(garmin ? ["mcp-client-2025-11-20" as const] : [])],
        fallbacks: "default",
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" },
        system: systemPrompt(name, garmin),
        tools,
        ...(garmin
          ? {
              mcp_servers: [
                { type: "url" as const, name: GARMIN, url: process.env.ATHLETEDATA_MCP_URL!, authorization_token: process.env.ATHLETEDATA_TOKEN! },
              ],
            }
          : {}),
        messages,
      });
      stream.on("text", (v) => emit({ t: "text", v }));
      stream.on("streamEvent", (ev) => {
        if (ev.type !== "content_block_start") return;
        const b = ev.content_block;
        if (b.type === "tool_use") emit({ t: "tool", v: TOOL_LABELS[b.name] ?? "Working" });
        if (b.type === "mcp_tool_use") emit({ t: "tool", v: "Checking Garmin" });
      });
      const msg = await stream.finalMessage();

      // Keep Claude's turn exactly as sent (thinking, fallback and Garmin blocks included).
      messages.push({ role: "assistant", content: msg.content });

      if (msg.stop_reason === "refusal") {
        emit({ t: "error", v: "Claude couldn't help with that one. Try rephrasing it." });
        break;
      }
      if (msg.stop_reason === "pause_turn") continue;
      if (msg.stop_reason !== "tool_use") break;

      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const b of msg.content) {
        if (b.type !== "tool_use") continue;
        const tool = TOOLS.find((t) => t.name === b.name);
        try {
          if (!tool) throw new Error(`Unknown tool ${b.name}`);
          const out = await tool.run((b.input ?? {}) as Record<string, unknown>);
          if (CHANGES.has(b.name)) changed = true;
          results.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(out) });
        } catch (e) {
          results.push({ type: "tool_result", tool_use_id: b.id, content: e instanceof Error ? e.message : "Failed", is_error: true });
        }
      }
      messages.push({ role: "user", content: results });
      await save();
    }
    await save();
    if (changed) emit({ t: "changed" });
    emit({ t: "done" });
  } catch (e) {
    // Save what we have so far (the person's message, and any finished turns).
    if (messages.length === chat.messages.length + (where ? 2 : 1)) messages.splice(chat.messages.length);
    await save().catch(() => {});
    console.error("[coach]", e);
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    emit({
      t: "error",
      v:
        status === 401
          ? "The Claude key isn't working. It needs replacing in the app's settings."
          : status === 429 || status === 529
            ? "Claude is busy right now. Try again in a minute."
            : status === 400 && photos.length
              ? "Claude couldn't open that photo. Try a screenshot instead."
              : status === 413
                ? "That photo is too big. Try a smaller screenshot."
                : "Something went wrong. Try again.",
    });
  }
}
