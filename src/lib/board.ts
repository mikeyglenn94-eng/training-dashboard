/** Lift board data: one row per main lift, one cell per week (scheme + target), plus what was logged. */
import { mainSets, setText } from "./sets";
import { sql } from "@/lib/db";
import { addDays, diffDays, today, weekStart } from "@/lib/dates";
import type { Exercise } from "@/lib/data";
import { counts, nameKey, cellSets, cellLabel, DEFAULT_LIFTS, type Board, type BoardLift, type Top } from "@/lib/board-core";
import { uid } from "./user";

const parse = <T,>(v: unknown, fallback: T): T => {
  try {
    return (typeof v === "string" ? JSON.parse(v) : v ?? fallback) as T;
  } catch {
    return fallback;
  }
};

const toBoard = (r: Record<string, unknown>): Board => ({
  id: r.id as number,
  name: r.name as string,
  startDay: r.start_day as string,
  weeks: r.weeks as number,
  lifts: parse<BoardLift[]>(r.lifts, []),
});

export const newId = () => Math.random().toString(36).slice(2, 10);
export const emptyLift = (name: string, weeks: number, match: string[] = []): BoardLift => ({
  id: newId(),
  name,
  match,
  cells: Array.from({ length: weeks }, () => ({ scheme: "", target: "" })),
});

export function weekOf(b: Pick<Board, "startDay">, day: string) {
  return Math.floor(diffDays(b.startDay, day) / 7) + 1;
}
export const endDay = (b: Pick<Board, "startDay" | "weeks">) => addDays(b.startDay, b.weeks * 7 - 1);

export async function listBoards(): Promise<Board[]> {
  return (await sql("SELECT * FROM boards WHERE user_id = $1 ORDER BY start_day DESC, id DESC", [await uid()])).map(toBoard);
}

export async function getBoard(id: number): Promise<Board | null> {
  const [r] = await sql("SELECT * FROM boards WHERE id = $1 AND user_id = $2", [id, await uid()]);
  return r ? toBoard(r) : null;
}

/** The board running today, else the newest one; makes a first board if there are none. */
export async function currentBoard(): Promise<Board> {
  const all = await listBoards();
  const t = today();
  const hit = all.find((b) => b.startDay <= t && t <= endDay(b)) ?? all[0];
  if (hit) return hit;
  const start = weekStart(t);
  const [r] = await sql("INSERT INTO boards (name, start_day, weeks, lifts, user_id) VALUES ($1,$2,$3,$4,$5) RETURNING *", [
    "Strength block", start, 6, DEFAULT_LIFTS.map((n) => emptyLift(n, 6)), await uid(),
  ]);
  return toBoard(r);
}

export async function saveBoard(b: Board) {
  await sql("UPDATE boards SET name=$1, start_day=$2, weeks=$3, lifts=$4 WHERE id=$5 AND user_id=$6", [b.name, b.startDay, b.weeks, b.lifts, b.id, await uid()]);
}

/** Heaviest set per lift per week from the lifting logs (index 0 = week 1). */
export async function boardActuals(b: Board): Promise<Record<string, (Top | null)[]>> {
  const rows = await sql("SELECT day, exercises FROM strength_sessions WHERE day >= $1 AND day <= $2 AND user_id = $3 ORDER BY day, id", [b.startDay, endDay(b), await uid()]);
  const out: Record<string, (Top | null)[]> = Object.fromEntries(b.lifts.map((l) => [l.id, Array(b.weeks).fill(null)]));
  for (const r of rows) {
    const w = weekOf(b, r.day) - 1;
    for (const e of parse<Exercise[]>(r.exercises, [])) {
      for (const l of b.lifts) {
        if (!counts(l, e.name)) continue;
        for (const s of mainSets(e.sets)) {
          if (s.weight == null) continue;
          const cur = out[l.id][w];
          if (!cur || s.weight > cur.weight || (s.weight === cur.weight && (s.reps ?? 0) > (cur.reps ?? 0)))
            out[l.id][w] = { weight: s.weight, reps: s.reps ?? null, day: r.day, sets: setText(e.sets),
              list: mainSets(e.sets).filter((x) => x.weight != null || x.reps != null).map((x) => ({ weight: x.weight ?? null, reps: x.reps ?? null })),
            };
        }
      }
    }
  }
  return out;
}

export type Hint = { label: string; sets: { weight: number | null; reps: number | null }[] };

/** What the board says for each lift on a day, keyed by every exercise name that counts for it (for the logger). */
export async function boardHintsFor(day: string, names: string[]): Promise<Record<string, Hint>> {
  const all = await listBoards();
  const b = all.find((x) => x.startDay <= day && day <= endDay(x));
  if (!b) return {};
  const w = weekOf(b, day);
  const out: Record<string, Hint> = {};
  for (const l of b.lifts) {
    const c = l.cells[w - 1];
    if (!c || (!c.scheme.trim() && !c.target.trim())) continue;
    const hint = { label: `Block W${w}: ${cellLabel(c)}`, sets: cellSets(c) };
    for (const n of [l.name, ...l.match, ...names.filter((x) => counts(l, x))]) out[nameKey(n)] = hint;
  }
  return out;
}
