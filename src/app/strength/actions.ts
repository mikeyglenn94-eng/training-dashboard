"use server";

import { revalidatePath } from "next/cache";
import { addDays, isDay, today, weekStart } from "@/lib/dates";
import { emptyLift, getBoard, saveBoard, newId, currentBoard } from "@/lib/board";
import { sql } from "@/lib/db";
import { uid } from "@/lib/user";

const str = (v: unknown, max = 60) => String(v ?? "").trim().slice(0, max);
const done = () => revalidatePath("/", "layout");

async function load(id: number) {
  const b = await getBoard(Number(id));
  if (!b) throw new Error("Board not found");
  return b;
}

/** Set one week's scheme and target; optionally copy the scheme (and target) to every later week. */
export async function saveCell(boardId: number, liftId: string, week: number, cell: { scheme: string; target: string }, fillRest: boolean) {
  const b = await load(boardId);
  const l = b.lifts.find((x) => x.id === liftId);
  if (!l || week < 1 || week > b.weeks) return;
  const c = { scheme: str(cell.scheme, 40), target: str(cell.target, 40) };
  for (let w = week; w <= (fillRest ? b.weeks : week); w++) l.cells[w - 1] = { ...c };
  await saveBoard(b);
  done();
}

export async function saveLift(boardId: number, lift: { id?: string; name: string; match: string[] }) {
  const b = await load(boardId);
  const name = str(lift.name);
  if (!name) return;
  const match = (Array.isArray(lift.match) ? lift.match : []).map((m) => str(m, 80)).filter(Boolean).slice(0, 20);
  const l = lift.id ? b.lifts.find((x) => x.id === lift.id) : null;
  if (l) Object.assign(l, { name, match });
  else b.lifts.push(emptyLift(name, b.weeks, match));
  await saveBoard(b);
  done();
}

export async function deleteLift(boardId: number, liftId: string) {
  const b = await load(boardId);
  b.lifts = b.lifts.filter((x) => x.id !== liftId);
  await saveBoard(b);
  done();
}

export async function moveLift(boardId: number, liftId: string, dir: -1 | 1) {
  const b = await load(boardId);
  const i = b.lifts.findIndex((x) => x.id === liftId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= b.lifts.length) return;
  [b.lifts[i], b.lifts[j]] = [b.lifts[j], b.lifts[i]];
  await saveBoard(b);
  done();
}

export async function saveBoardInfo(boardId: number, info: { name: string; startDay: string; weeks: number }) {
  const b = await load(boardId);
  const weeks = Math.min(Math.max(Math.round(Number(info.weeks) || 6), 1), 16);
  b.name = str(info.name) || b.name;
  if (isDay(info.startDay)) b.startDay = weekStart(info.startDay);
  // Keep the cells in step with the number of weeks.
  for (const l of b.lifts) l.cells = Array.from({ length: weeks }, (_, i) => l.cells[i] ?? { scheme: "", target: "" });
  b.weeks = weeks;
  await saveBoard(b);
  done();
}

/** Start the next block: same lifts, empty weeks, beginning the Monday after this one ends (or this week). */
export async function newBoard(): Promise<number> {
  const cur = await currentBoard();
  const after = addDays(cur.startDay, cur.weeks * 7);
  const start = after > today() ? after : weekStart(today());
  const [r] = await sql("INSERT INTO boards (name, start_day, weeks, lifts, user_id) VALUES ($1,$2,$3,$4,$5) RETURNING id", [
    "Strength block", start, cur.weeks,
    cur.lifts.map((l) => ({ id: newId(), name: l.name, match: l.match, cells: Array.from({ length: cur.weeks }, () => ({ scheme: "", target: "" })) })),
    await uid(),
  ]);
  done();
  return r.id as number;
}

export async function deleteBoard(boardId: number) {
  await sql("DELETE FROM boards WHERE id = $1 AND user_id = $2", [Number(boardId), await uid()]);
  done();
}
