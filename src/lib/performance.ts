/**
 * Performance over time, for the Weight page: is strength going up or down, is running going up or
 * down? Both are a smoothed trend of every session (like the weight trend), shown as a % change from
 * the start of the chosen range.
 *
 * Strength: each session's score for a Block planner lift is the average estimated 1RM (Epley, sets
 * of 12 reps or fewer) of its 3 best sets; each session moves that lift's trend 30% of the way to it.
 * Running: every run with heart rate that isn't an easy run scores speed per heartbeat (faster at the
 * same heart rate = fitter); each moves the trend 20% of the way to it. A run is easy when the planned
 * run that day, or the Strava name, says "easy" or "recovery" (heart rate can't tell them apart).
 * Easy runs don't score but still count as training.
 * Time off: after 2 weeks with no session the trend fades (strength −1.5% a week, running −1% a
 * week) and is drawn dashed until training starts again.
 */
import { sql } from "./db";
import { addDays, diffDays, today } from "./dates";
import { e1rm } from "./progress";
import { counts, type BoardLift } from "./board-core";
import { currentBoard } from "./board";
import type { Exercise } from "./data";
import { uid } from "./user";

export const GRACE_DAYS = 14;
const MIN_SESSIONS = 3;
const STRENGTH_PULL = 0.3;
const RUN_PULL = 0.2;
const STRENGTH_LOSS_PER_WEEK = 0.015;
const RUN_LOSS_PER_WEEK = 0.01;

/** One session's score: a lift's average e1RM, or a run's metres per heartbeat. Higher is better. */
export type Effort = { day: string; value: number };
/** The smoothed trend after each session. */
type TrendStep = { day: string; trend: number; n: number };
/** `active`: every training day (sorted), including ones that don't score, e.g. easy runs. */
export type Track = { steps: TrendStep[]; lossPerWeek: number; active: string[] };
export type PerfPoint = { day: string; strength: number | null; strengthFading: boolean; running: number | null; runningFading: boolean };

/** Sessions (sorted by day) → the trend after each one. Several on one day are taken in turn. */
export function track(efforts: Effort[], pull: number, lossPerWeek: number, active: string[] = []): Track {
  const steps: TrendStep[] = [];
  let trend: number | null = null;
  efforts.forEach((e, i) => {
    trend = trend == null ? e.value : trend + pull * (e.value - trend);
    steps.push({ day: e.day, trend, n: i + 1 });
  });
  return { steps, lossPerWeek, active: [...new Set([...active, ...efforts.map((e) => e.day)])].sort() };
}

/** The trend as of `day`, faded by time off since the last session (after 2 weeks). */
function trendOn(t: Track, day: string): { value: number; fresh: boolean } | null {
  let last: TrendStep | null = null;
  for (const s of t.steps) {
    if (s.day > day) break;
    last = s;
  }
  if (!last || last.n < MIN_SESSIONS) return null;
  let trained = last.day;
  for (const a of t.active) {
    if (a > day) break;
    trained = a;
  }
  const off = diffDays(trained, day);
  const fade = off <= GRACE_DAYS ? 1 : (1 - t.lossPerWeek) ** ((off - GRACE_DAYS) / 7);
  return { value: last.trend * fade, fresh: off <= GRACE_DAYS };
}

/**
 * Daily % change from `from` to `to`.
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
    lifts.forEach((t, i) => {
      const b = trendOn(t, d);
      if (!b) return;
      any = true;
      if (prev[i] != null) ratios.push(b.value / prev[i]!);
      prev[i] = b.value;
      if (b.fresh) liftFresh = true;
    });
    if (any) index = (index ?? 1) * (ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : 1);
    const r = trendOn(runs, d);
    if (r) runBase ??= r.value;
    out.push({
      day: d,
      strength: any && index != null ? (index - 1) * 100 : null,
      strengthFading: any && !liftFresh,
      running: r && runBase ? (r.value / runBase - 1) * 100 : null,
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
  const sessions = await sql("SELECT day, exercises FROM strength_sessions WHERE day >= $1 AND day <= $2 AND user_id = $3 ORDER BY day", [since, to, await uid()]);
  const lifts: Track[] = board.lifts.map((l: BoardLift) => {
    const efforts: Effort[] = [];
    for (const s of sessions) {
      const ex: Exercise[] = typeof s.exercises === "string" ? JSON.parse(s.exercises) : (s.exercises ?? []);
      const scores = ex
        .filter((e) => counts(l, e.name))
        .flatMap((e) => e.sets)
        .filter((x) => (x.weight ?? 0) > 0 && (x.reps ?? 0) > 0 && (x.reps ?? 0) <= 12)
        .map((x) => e1rm(x.weight!, x.reps!))
        .sort((a, b) => b - a)
        .slice(0, 3);
      if (scores.length) efforts.push({ day: s.day, value: scores.reduce((a, b) => a + b, 0) / scores.length });
    }
    return track(efforts, STRENGTH_PULL, STRENGTH_LOSS_PER_WEEK);
  });
  // Scored: runs with heart rate, at least 2 km and 10 minutes (shorter ones are too noisy), not easy.
  const [runRows, planRows] = await Promise.all([
    sql("SELECT day, sport, name, distance_m, moving_s, avg_hr FROM activities WHERE day >= $1 AND day <= $2 AND user_id = $3 ORDER BY start_epoch", [since, to, await uid()]),
    sql("SELECT day, title, notes FROM planned WHERE kind = 'run' AND day >= $1 AND day <= $2 AND user_id = $3", [since, to, await uid()]),
  ]);
  const EASY = /\b(easy|recovery)\b/i;
  const easyDays = new Set(planRows.filter((p) => EASY.test(`${p.title} ${p.notes}`)).map((p) => String(p.day)));
  const allRuns = runRows.filter((r) => /Run/.test(r.sport));
  const scored = allRuns.filter(
    (r) => Number(r.avg_hr) > 0 && Number(r.distance_m) >= 2000 && Number(r.moving_s) >= 600 && !easyDays.has(r.day) && !EASY.test(String(r.name)),
  );
  const runs = track(
    scored.map((r) => ({ day: r.day, value: Number(r.distance_m) / Number(r.moving_s) / (Number(r.avg_hr) / 60) })),
    RUN_PULL,
    RUN_LOSS_PER_WEEK,
    allRuns.map((r) => String(r.day)),
  );
  return {
    lifts: board.lifts.map((l, i) => ({ name: l.name, sessions: lifts[i].steps.length })),
    series: performanceSeries(lifts, runs, from, to),
  };
}
