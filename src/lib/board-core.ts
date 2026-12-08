/** Lift board: pure helpers shared by the page, the logger and the server (no database here). */

export type Cell = { scheme: string; target: string };
export type BoardLift = { id: string; name: string; match: string[]; cells: Cell[] };
export type Board = { id: number; name: string; startDay: string; weeks: number; lifts: BoardLift[] };
/** Heaviest set logged for a lift in one week. */
export type Top = {
  weight: number;
  reps: number | null;
  day: string;
  sets: string;
  /** Every set of the session that held the heaviest set, in order. */
  list: { weight: number | null; reps: number | null }[];
};

export const DEFAULT_LIFTS = ["Squat", "Bench press", "Deadlift", "Power clean"];

/** Lower-case letters only, so "Back Squat" and "back-squat" compare equal. */
export const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

const PREFIXES = ["", "back", "barbell", "flat", "conventional"];

/** Does a logged exercise count for this board lift? Same name (or "Back squat" for "Squat"), or ticked by hand. */
export function counts(l: Pick<BoardLift, "name" | "match">, exercise: string): boolean {
  const k = nameKey(exercise);
  const lk = nameKey(l.name);
  if (!k || !lk) return false;
  if (PREFIXES.some((p) => k === p + lk || k === p + lk + "s")) return true;
  return l.match.some((m) => nameKey(m) === k);
}

const nums = (s: string) => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) => Number(x.replace(",", ".")));

/** The heaviest target weight in a cell ("80/90/100" → 100), for the board and for on-track colours. */
export function topTarget(target: string): number | null {
  const n = nums(target);
  return n.length ? Math.max(...n) : null;
}

/**
 * A cell as sets for the logger: "5x5" / "5 x 3-5" → straight sets, "10/8/6/4" → one set per number.
 * Targets: one weight per set ("60/70/80/90"), or one weight for all straight sets, or the top set of a pyramid.
 */
export function cellSets(c: Cell): { weight: number | null; reps: number | null }[] {
  const s = c.scheme.trim();
  let reps: (number | null)[] = [];
  const straight = s.match(/^(\d{1,2})\s*[x×]\s*(\d{1,3})(\s*[-–]\s*\d{1,3})?/i);
  // A rep range ("6-8") leaves the reps for him to fill in.
  if (straight) reps = Array(Math.min(Number(straight[1]), 12)).fill(straight[3] ? null : Number(straight[2]));
  else if (/^\d{1,3}(\s*\/\s*\d{1,3})+/.test(s)) reps = s.split("/").map((x) => parseInt(x, 10)).slice(0, 12);
  if (!reps.length) return [];
  const w = nums(c.target);
  const pyramid = !straight;
  return reps.map((r, i) => ({
    reps: Number.isFinite(r) ? r : null,
    weight: w.length === reps.length ? w[i] : w.length === 1 ? (!pyramid || i === reps.length - 1 ? w[0] : null) : null,
  }));
}

export const cellLabel = (c: Cell) => [c.scheme.trim(), c.target.trim() && `@ ${c.target.trim()}${/kg$/i.test(c.target.trim()) ? "" : " kg"}`].filter(Boolean).join(" ");
