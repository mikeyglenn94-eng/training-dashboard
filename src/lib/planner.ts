/** Week planner data: saved sessions (templates), drafts, and where a day sits in the block. */
import { claimLock, getSetting, setSetting, sql } from "./db";
import { addDays, diffDays, label, weekStart } from "./dates";
import { endDay, listBoards, weekOf } from "./board";
import type { Board } from "./board-core";
import { draftNotes, templatesFromHistory, type PlanItem, type Template } from "./planner-core";
import { uid } from "./user";

const toTemplate = (r: Record<string, unknown>): Template => ({
  id: r.id as number,
  title: r.title as string,
  kind: r.kind as string,
  weekday: r.weekday as number,
  liftId: (r.lift_id as string | null) ?? null,
  mainName: r.main_name as string,
  accessories: r.accessories as string,
  position: r.position as number,
});

export async function listTemplates(): Promise<Template[]> {
  return (await sql("SELECT * FROM session_templates WHERE user_id = $1 ORDER BY weekday, position, id", [await uid()])).map(toTemplate);
}

/**
 * The first time: saved sessions made from the last 4 weeks of planned lifting, so nothing has to
 * be typed in. Returns how many were made.
 */
export async function seedTemplates(board: Board, before: string): Promise<number> {
  const me = await uid();
  // Two tabs opening the planner at once mustn't both make them.
  // Only ever once: if they're all deleted later, that's on purpose.
  if (await getSetting("plan_seeded")) return 0;
  if (!(await claimLock("plan_seed_lock", 30))) return 0;
  const [{ n }] = await sql("SELECT COUNT(*)::int AS n FROM session_templates WHERE user_id = $1", [me]);
  if (n > 0) return 0;
  const rows = await sql("SELECT day, title, notes FROM planned WHERE user_id = $1 AND kind = 'strength' AND day >= $2 AND day < $3", [me, addDays(before, -28), before]);
  const made = templatesFromHistory(
    rows.map((r) => ({ day: r.day as string, title: r.title as string, notes: r.notes as string, weekday: diffDays(weekStart(r.day as string), r.day as string) })),
    board.lifts,
  );
  await setSetting("plan_seeded", "1");
  for (const t of made) {
    await sql("INSERT INTO session_templates (user_id, title, kind, weekday, lift_id, main_name, accessories, position) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [
      me, t.title, t.kind, t.weekday, t.liftId, t.mainName, t.accessories, t.position,
    ]);
  }
  return made.length;
}

/** The block a day falls in, and which week of it. */
export type BlockAt = { board: Board; week: number; weeks: number; name: string };

export function blockAt(boards: Board[], day: string): BlockAt | null {
  const b = boards.find((x) => x.startDay <= day && day <= endDay(x));
  return b ? { board: b, week: weekOf(b, day), weeks: b.weeks, name: b.name } : null;
}

/** "Build · Week 3 of 6" for a day, or null outside any block. */
export async function blockLabel(day: string): Promise<string | null> {
  const at = blockAt(await listBoards(), day);
  return at ? `${at.name} · Week ${at.week} of ${at.weeks}` : null;
}

export async function draftsBetween(from: string, to: string): Promise<PlanItem[]> {
  const rows = await sql("SELECT * FROM plan_drafts WHERE user_id = $1 AND day >= $2 AND day <= $3 ORDER BY day, id", [await uid(), from, to]);
  return rows.map((r) => ({ id: r.id as number, day: r.day as string, kind: r.kind as string, title: r.title as string, notes: r.notes as string, draft: true }));
}

/**
 * Draft a week's lifting from the saved sessions and that week of the block. Replaces the week's
 * earlier drafts, and skips a session that's already on the calendar that week (same title).
 */
export async function fillWeek(monday: string): Promise<{ made: number; skipped: string[]; block: string | null }> {
  const me = await uid();
  const sunday = addDays(monday, 6);
  const [templates, boards, existing] = await Promise.all([
    listTemplates(),
    listBoards(),
    sql("SELECT title FROM planned WHERE user_id = $1 AND day >= $2 AND day <= $3", [me, monday, sunday]),
  ]);
  const at = blockAt(boards, monday);
  const have = new Set(existing.map((r) => String(r.title).trim().toLowerCase()));
  await sql("DELETE FROM plan_drafts WHERE user_id = $1 AND day >= $2 AND day <= $3", [me, monday, sunday]);
  let made = 0;
  const skipped: string[] = [];
  for (const t of templates) {
    if (have.has(t.title.trim().toLowerCase())) {
      skipped.push(t.title);
      continue;
    }
    const notes = at ? draftNotes(t, at.board.lifts, at.week) : draftNotes({ ...t, liftId: null }, [], 1);
    await sql("INSERT INTO plan_drafts (user_id, day, kind, title, notes, template_id) VALUES ($1,$2,$3,$4,$5,$6)", [
      me, addDays(monday, t.weekday), t.kind, t.title, notes, t.id,
    ]);
    made++;
  }
  return { made, skipped, block: at ? `${at.name} · Week ${at.week} of ${at.weeks}` : null };
}

/** Put a week's drafts on the calendar. */
export async function publishWeek(monday: string): Promise<number> {
  const me = await uid();
  const drafts = await draftsBetween(monday, addDays(monday, 6));
  for (const d of drafts) {
    await sql("INSERT INTO planned (day, kind, title, notes, user_id) VALUES ($1,$2,$3,$4,$5)", [d.day, d.kind, d.title, d.notes, me]);
  }
  await sql("DELETE FROM plan_drafts WHERE user_id = $1 AND id = ANY($2)", [me, drafts.map((d) => d.id)]);
  return drafts.length;
}

export const weekTitle = (monday: string) => `${label(monday, { day: "numeric", month: "short" })} – ${label(addDays(monday, 6), { day: "numeric", month: "short" })}`;
