/**
 * Nutrition score for one day, 0–10, with each part. Pure (no database), so tests can run it.
 * Mikey's definition (Jan 2027): calories vs goal, protein vs goal, carbs vs goal, then whether
 * the food was whole or processed. Each is worth 2.5. His goals are the ones in MyFitnessPal,
 * typed into Settings because the link only sends food, not goals.
 */

/** whole = close to how it grew; basic = simple or lightly processed; processed = factory-made, fried, sweets. */
export type FoodLevel = "whole" | "basic" | "processed";
export type Goals = { kcal: number; protein: number; carbs: number };
export type ScoredItem = { name: string; kcal: number | null; level: FoodLevel | null };
export type ScorePart = { label: string; text: string; points: number };
export type FoodScore = { score: number; parts: ScorePart[]; worst: string | null };

export const PART_POINTS = 2.5;
const CREDIT: Record<FoodLevel, number> = { whole: 1, basic: 0.6, processed: 0 };

/** 1 when `off` (a share of the goal) is within `ok`, falling to 0 at `zero`. */
const fall = (off: number, ok: number, zero: number) => Math.max(0, Math.min(1, (zero - off) / (zero - ok)));

export function foodScore(eaten: Goals, goals: Goals, items: ScoredItem[]): FoodScore | null {
  const kcalOf = (xs: ScoredItem[]) => xs.reduce((t, i) => t + (i.kcal ?? 0), 0);
  const total = kcalOf(items);
  const known = items.filter((i) => i.level);
  const knownKcal = kcalOf(known);
  // Too much of the day not sorted yet: no score rather than a wrong one.
  if (!total || knownKcal < total * 0.8) return null;

  const share = known.reduce((t, i) => t + (i.kcal ?? 0) * CREDIT[i.level!], 0) / knownKcal;
  const processed = known.filter((i) => i.level === "processed");
  const worst = [...processed].sort((a, b) => (b.kcal ?? 0) - (a.kcal ?? 0))[0];

  const n = (x: number) => Math.round(x).toLocaleString("en-GB");
  const off = (k: keyof Goals) => (eaten[k] - goals[k]) / goals[k];
  const raw = [
    // Over or under both count: full marks within 5%, none at 30% out.
    { label: "Calories", text: `${n(eaten.kcal)} of ${n(goals.kcal)}`, x: fall(Math.abs(off("kcal")), 0.05, 0.3) },
    // Only falling short counts: full marks from 95% of the goal, none at half.
    { label: "Protein", text: `${n(eaten.protein)} of ${n(goals.protein)} g`, x: fall(-off("protein"), 0.05, 0.5) },
    // Over or under both count, with more room: within 10%, none at 50% out.
    { label: "Carbs", text: `${n(eaten.carbs)} of ${n(goals.carbs)} g`, x: fall(Math.abs(off("carbs")), 0.1, 0.5) },
    { label: "Whole foods", text: `${Math.round((kcalOf(processed) / knownKcal) * 100)}% processed`, x: share },
  ];
  return {
    score: Math.round(raw.reduce((t, p) => t + p.x * PART_POINTS, 0) * 10) / 10,
    parts: raw.map((p) => ({ label: p.label, text: p.text, points: Math.round(p.x * PART_POINTS * 10) / 10 })),
    worst: worst ? worst.name : null,
  };
}

/** Goals with the day they started, oldest first, so changing them never re-scores earlier days. */
export type GoalsFrom = Goals & { from: string };

/** The goals in force on a day; days before the first ones use the first. */
export function goalsOn(list: GoalsFrom[], day: string): Goals | null {
  return [...list].reverse().find((g) => g.from <= day) ?? list[0] ?? null;
}

export function withGoals(list: GoalsFrom[], from: string, goals: Goals): GoalsFrom[] {
  return [...list.filter((g) => g.from < from), { from, ...goals }];
}
