"use server";

import { revalidatePath } from "next/cache";
import { addDays, isDay, today, weekStart } from "@/lib/dates";
import { sql } from "@/lib/db";
import { addLifting, fillWeek, publishWeek } from "@/lib/planner";
import { getBoard, saveBoard } from "@/lib/board";
import { KINDS } from "@/lib/sports";
import { uid } from "@/lib/user";

const str = (v: unknown, max = 80) => String(v ?? "").trim().slice(0, max);
const done = () => revalidatePath("/", "layout");
const monday = (v: unknown) => (isDay(v) ? weekStart(v) : null);

export async function fillWeekAction(week: string) {
  const m = monday(week);
  if (!m) return { made: 0, skipped: [] as string[], block: null as string | null };
  const r = await fillWeek(m);
  done();
  return r;
}

/** Schedule: put the week's lifting on the calendar. */
export async function addLiftingAction(week: string) {
  const m = monday(week);
  if (!m) return null;
  const r = await addLifting(m, today());
  done();
  return r;
}

export async function publishWeekAction(week: string) {
  const m = monday(week);
  if (!m) return 0;
  const n = await publishWeek(m);
  done();
  return n;
}

export async function clearDraftsAction(week: string) {
  const m = monday(week);
  if (!m) return;
  await sql("DELETE FROM plan_drafts WHERE user_id = $1 AND day >= $2 AND day <= $3", [await uid(), m, addDays(m, 6)]);
  done();
}

export async function moveDraftAction(id: number, day: string) {
  if (!Number.isInteger(id) || !isDay(day)) return;
  await sql("UPDATE plan_drafts SET day = $1 WHERE id = $2 AND user_id = $3", [day, id, await uid()]);
  done();
}

export async function saveDraftAction(id: number, title: string, notes: string) {
  if (!Number.isInteger(id)) return;
  await sql("UPDATE plan_drafts SET title = $1, notes = $2 WHERE id = $3 AND user_id = $4", [str(title) || "Session", str(notes, 4000), id, await uid()]);
  done();
}

export async function deleteDraftAction(id: number) {
  await sql("DELETE FROM plan_drafts WHERE id = $1 AND user_id = $2", [Number(id), await uid()]);
  done();
}

export type TemplateInput = { id?: number; title: string; kind: string; weekday: number; liftId: string | null; mainName: string; accessories: string };

export async function saveTemplateAction(t: TemplateInput) {
  const title = str(t.title);
  if (!title) return;
  const kind = KINDS.some((k) => k.id === t.kind) ? t.kind : "strength";
  const weekday = Math.min(Math.max(Math.round(Number(t.weekday) || 0), 0), 6);
  const vals = [title, kind, weekday, t.liftId ? str(t.liftId, 20) : null, str(t.mainName), str(t.accessories, 4000)];
  const me = await uid();
  if (t.id) await sql("UPDATE session_templates SET title=$1, kind=$2, weekday=$3, lift_id=$4, main_name=$5, accessories=$6 WHERE id=$7 AND user_id=$8", [...vals, t.id, me]);
  else await sql("INSERT INTO session_templates (title, kind, weekday, lift_id, main_name, accessories, user_id, position) VALUES ($1,$2,$3,$4,$5,$6,$7, 99)", [...vals, me]);
  done();
}

export async function deleteTemplateAction(id: number) {
  await sql("DELETE FROM session_templates WHERE id = $1 AND user_id = $2", [Number(id), await uid()]);
  done();
}

/**
 * Repeat a week of the block (ill, away, or it just needs another go): every lift's week N is
 * copied in after it and the block gets one week longer, so the rest of it moves back a week.
 */
export async function repeatWeekAction(boardId: number, week: number) {
  const b = await getBoard(Number(boardId));
  if (!b || !Number.isInteger(week) || week < 1 || week > b.weeks || b.weeks >= 16) return;
  for (const l of b.lifts) {
    const cells = Array.from({ length: b.weeks }, (_, i) => l.cells[i] ?? { scheme: "", target: "" });
    cells.splice(week, 0, { ...cells[week - 1] });
    l.cells = cells;
  }
  b.weeks += 1;
  await saveBoard(b);
  done();
}
