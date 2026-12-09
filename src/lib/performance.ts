/**
 * Performance over time, for the Weight page: is strength going up or down, is running going up or
 * down? Both are shown as a % change from the start of the chosen range.
 *
 * Strength: for each Block planner lift, the estimated 1RM (Epley, sets of 12 reps or fewer) of the
 * best session in the 8 weeks up to the last time that lift was trained. Running: the estimated 5K
 * (Riegel) of the best run of 3 km+ in the 8 weeks up to the last run.
 * While training carries on the number holds; after 2 weeks with no training at all it fades
 * (strength −1.5% a week, 5K 1% slower a week) and is drawn dashed until training starts again.
 */
import { sql } from "./db";
import { addDays, diffDays, today } from "./dates";
import { e1rm } from "./progress";
import { counts, type BoardLift } from "./board-core";
import { currentBoard } from "./board";
import type { Exercise } from "./data";

export const GRACE_DAYS = 14;
export const WINDOW_DAYS = 56;
const STRENGTH_LOSS_PER_WEEK = 0.015;
const RUN_SLOWER_PER_WEEK = 0.01;

/** One result on one day: a lift's e1RM, or a run's 5K estimate in seconds. */
export type Effort = { day: string; value: number };
/** Results, plus every day that kind of training happened (sorted), which is what keeps them fresh. */
export type Track = { efforts: Effort[]; active: string[] };
export type PerfPoint = { day: string; strength: number | null; strengthFading: boolean; running: number | null; runningFading: boolean };

const strengthAfter = (off: number) => (off <= GRACE_DAYS ? 1 : (1 - STRENGTH_LOSS_PER_WEEK) ** ((off - GRACE_DAYS) / 7));
const slowerAfter = (off: number) => (off <= GRACE_DAYS ? 1 : (1 + RUN_SLOWER_PER_WEEK) ** ((off - GRACE_DAYS) / 7));

/**
 * The number as of `day`: the best effort in the 8 weeks up to the last training day, faded by the
 * time off since then. Nothing until 2 weeks after the first effort, so one early session can't set
 * a misleading starting point.
 */
function bestOn(t: Track, day: string, higherIsBetter: boolean): { value: number; fresh: boolean } | null {
  if (!t.efforts.length || diffDays(t.efforts[0].day, day) < GRACE_DAYS) return null;
  let last: string | null = null;
  for (const a of t.active) {
    if (a > day) break;
    last = a;
  }
  if (!last) return null;
  const from = addDays(last, -WINDOW_DAYS);
  let best: number | null = null;
  for (const e of t.efforts) {
    if (e.day > last) break;
    if (e.day < from) continue;
    if (best == null || (higherIsBetter ? e.value > best : e.value < best)) best = e.value;
  }
  if (best == null) return null;
  const off = diffDays(last, day);
  return { value: higherIsBetter ? best * strengthAfter(off) : best * slowerAfter(off), fresh: off <= GRACE_DAYS };
}

/**
 * Daily % change from `from` to `to`. Running = change in 5K speed (+ = faster).
 * Strength is chained day to day: each day moves by the average change of the lifts that had a value
 * the day before too, so a lift that starts counting partway through doesn't jolt the line.
 */
export function performanceSeries(lifts: Track[], runs: Track, from: string, to: string): PerfPoint[] {
  const out: PerfPoint[] = [];
  const prev: (number | null)[] = lifts.map(() => null);
  let index: number | null = null; // strength as a multiple of the start (1 = no change)
  let runBase: number | null = null;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const ratios: number[] = [];
    let any = false;
    let liftFresh = false;
    lifts.forEach((track, i) => {
      const b = bestOn(track, d, true);
      if (!b) return;
      any = true;
      if (prev[i] != null) ratios.push(b.value / prev[i]!);
      prev[i] = b.value;
      if (b.fresh) liftFresh = true;
    });
    if (any) index = (index ?? 1) * (ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : 1);
    const r = bestOn(runs, d, false);
    if (r) runBase ??= r.value;
    out.push({
      day: d,
      strength: any && index != null ? (index - 1) * 100 : null,
      strengthFading: any && !liftFresh,
      running: r && runBase ? (runBase / r.value - 1) * 100 : null,
      runningFading: !!r && !r.fresh,
    });
  }
  return out;
}

/** The person's lifting and running efforts, and the % change series for a date range. */
export async function performance(from: string, to = today()) {
  const board = await currentBoard();
  // Look back far enough that the first day of the range already has a value to start from.
  const since = addDays(from, -180);
  const sessions = await sql("SELECT day, exercises FROM strength_sessions WHERE day >= $1 AND day <= $2 ORDER BY day", [since, to]);
  const lifts: Track[] = board.lifts.map((l: BoardLift) => {
    const byDay = new Map<string, number>();
    const active = new Set<string>();
    for (const s of sessions) {
      const ex: Exercise[] = typeof s.exercises === "string" ? JSON.parse(s.exercises) : (s.exercises ?? []);
      for (const e of ex) {
        if (!counts(l, e.name)) continue;
        for (const set of e.sets) {
          const w = set.weight ?? 0;
          const r = set.reps ?? 0;
          if (w > 0 || r > 0) active.add(s.day);
          if (w <= 0 || r <= 0 || r > 12) continue;
          const v = e1rm(w, r);
          if (v > (byDay.get(s.day) ?? 0)) byDay.set(s.day, v);
        }
      }
    }
    return {
      efforts: [...byDay].map(([day, value]) => ({ day, value })).sort((a, b) => (a.day < b.day ? -1 : 1)),
      active: [...active].sort(),
    };
  });
  // Every run counts as training; runs of 3 km+ also give a 5K estimate.
  const runRows = await sql("SELECT day, sport, distance_m, moving_s FROM activities WHERE day >= $1 AND day <= $2 ORDER BY day", [since, to]);
  const allRuns = runRows.filter((r) => /Run/.test(r.sport));
  const runs: Track = {
    efforts: allRuns
      .filter((r) => Number(r.distance_m) >= 3000 && Number(r.moving_s) > 0)
      .map((r) => ({ day: r.day, value: Number(r.moving_s) * (5000 / Number(r.distance_m)) ** 1.06 })),
    active: [...new Set(allRuns.map((r) => String(r.day)))].sort(),
  };
  return {
    lifts: board.lifts.map((l, i) => ({ name: l.name, sessions: lifts[i].efforts.length })),
    series: performanceSeries(lifts, runs, from, to),
  };
}
