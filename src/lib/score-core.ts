/**
 * The plan score: how closely a session matched what was planned, 1–5, with the reasons.
 * Pure (no database), so tests can run it. Mikey asked for an unbiased score next to his own
 * 1–5 (Dec 2026); for runs the plan is his coach's, for lifting it's the Board.
 *
 * Running too fast on an easy day counts against it the same as too slow: the score is about
 * doing the plan, not about effort.
 */

export type PaceCheck = { label: string; meters: number; pace: number; lo: number; hi: number };
export type LiftCheck = { name: string; targets: { weight: number | null; reps: number | null }[]; done: { weight: number | null; reps: number | null }[] };
export type PlanScore = { score: number; reasons: string[] };

/** 1 on target, falling away the further off it is. Seconds per km. */
function paceHit(c: PaceCheck) {
  const off = c.pace < c.lo ? c.lo - c.pace : c.pace > c.hi ? c.pace - c.hi : 0;
  return off <= 5 ? 1 : off <= 12 ? 0.7 : off <= 20 ? 0.4 : 0.1;
}

/** 0–1 → 1–5 in half steps. */
const toFive = (x: number) => Math.round((1 + 4 * Math.max(0, Math.min(1, x))) * 2) / 2;

const km1 = (m: number) => (Math.round(m / 100) / 10).toFixed(1);

/** A run against its plan: distance done, and pace for every part that had a target. */
export function runPlanScore(input: { plannedKm: number | null; doneMeters: number; paces: PaceCheck[] }): PlanScore | null {
  const { plannedKm, doneMeters, paces } = input;
  const reasons: string[] = [];
  let dist: number | null = null;
  if (plannedKm) {
    dist = Math.min(doneMeters / 1000 / plannedKm, 1);
    reasons.push(dist >= 0.97 ? `Full distance (${km1(doneMeters)} km)` : `${km1(doneMeters)} of ${plannedKm} km`);
  }
  let pace: number | null = null;
  if (paces.length) {
    const total = paces.reduce((t, c) => t + c.meters, 0) || 1;
    pace = paces.reduce((t, c) => t + paceHit(c) * c.meters, 0) / total;
    const on = paces.filter((c) => paceHit(c) >= 1).length;
    const fast = paces.filter((c) => c.pace < c.lo - 5).length;
    const slow = paces.filter((c) => c.pace > c.hi + 5).length;
    const what = paces.length === 1 ? (paces[0].label || "Pace") : "parts";
    reasons.push(
      paces.length === 1
        ? `${what} ${paceHit(paces[0]) >= 1 ? "on target" : fast ? "faster than planned" : slow ? "slower than planned" : "close to target"}`
        : `${on} of ${paces.length} ${what} on pace${fast ? ` · ${fast} too fast` : ""}${slow ? ` · ${slow} too slow` : ""}`,
    );
  }
  if (dist == null && pace == null) return null;
  const x = dist != null && pace != null ? 0.4 * dist + 0.6 * pace : (dist ?? pace)!;
  return { score: toFive(x), reasons };
}

/** One set against its target: weight and reps both met = 1. */
function setHit(t: LiftCheck["targets"][number], d: LiftCheck["done"][number] | undefined) {
  if (!d || (d.weight == null && d.reps == null)) return 0;
  const w = t.weight == null || d.weight == null ? 1 : d.weight >= t.weight ? 1 : d.weight >= t.weight * 0.95 ? 0.6 : 0.3;
  const r = t.reps == null || d.reps == null ? 1 : d.reps >= t.reps ? 1 : d.reps >= t.reps - 1 ? 0.7 : 0.4;
  return w * r;
}

/** A lifting session: sets done vs planned, and the Board lifts set by set against their targets. */
export function liftPlanScore(input: { plannedSets: number; doneSets: number; lifts: LiftCheck[] }): PlanScore | null {
  const { plannedSets, doneSets, lifts } = input;
  const reasons: string[] = [];
  let sets: number | null = null;
  if (plannedSets > 0) {
    sets = Math.min(doneSets / plannedSets, 1);
    reasons.push(`${Math.min(doneSets, plannedSets)} of ${plannedSets} planned sets`);
  }
  const withTargets = lifts.filter((l) => l.targets.length && l.targets.some((t) => t.weight != null || t.reps != null));
  let board: number | null = null;
  if (withTargets.length) {
    const scores = withTargets.map((l) => {
      const hits = l.targets.map((t, i) => setHit(t, l.done[i]));
      const full = hits.filter((h) => h >= 1).length;
      reasons.push(`${l.name}: ${full} of ${l.targets.length} sets at target`);
      return hits.reduce((a, b) => a + b, 0) / hits.length;
    });
    board = scores.reduce((a, b) => a + b, 0) / scores.length;
  }
  if (sets == null && board == null) return null;
  const x = sets != null && board != null ? 0.4 * sets + 0.6 * board : (sets ?? board)!;
  return { score: toFive(x), reasons };
}

export const SCORE_WORDS = ["", "Awful", "Poor", "OK", "Good", "Great"];
