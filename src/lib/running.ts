import type { Lap } from "./strava";

/** "5:15" → 315 seconds per km. */
export function paceToSec(p: string): number {
  const [m, s] = p.split(":").map(Number);
  return m * 60 + s;
}

export function secToPace(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Every distinct target pace written in a plan, e.g. "at 4:22/km". */
export function targetPaces(text: string): number[] {
  const out = new Set<number>();
  for (const m of text.matchAll(/(\d{1,2}):(\d{2})\s*(?:\/|per\s*)\s*km/gi)) out.add(Number(m[1]) * 60 + Number(m[2]));
  return [...out].sort((a, b) => a - b);
}

/** Planned distance from the title, else the biggest "Nkm" in the details. */
export function plannedKm(title: string, notes: string): number | null {
  const pick = (t: string) => {
    const all = [...t.matchAll(/(\d+(?:\.\d+)?)\s*km\b/gi)].map((m) => Number(m[1]));
    return all.length ? Math.max(...all) : null;
  };
  return pick(title) ?? pick(notes);
}

export type PaceGroup = { target: number; laps: number; avg: number; diff: number };

/**
 * Put each lap with the nearest target pace and average each group (weighted by distance).
 * Laps under 150 m are ignored (button presses, standing still).
 */
export function compareLaps(laps: Lap[], targets: number[]): { groups: PaceGroup[]; lapTargets: (number | null)[] } {
  const lapTargets = laps.map((l) => {
    if (!targets.length || l.distance_m < 150 || !l.moving_s) return null;
    const pace = l.moving_s / (l.distance_m / 1000);
    return targets.reduce((best, t) => (Math.abs(t - pace) < Math.abs(best - pace) ? t : best), targets[0]);
  });
  const groups = targets
    .map((t) => {
      const mine = laps.filter((_, i) => lapTargets[i] === t);
      const dist = mine.reduce((a, l) => a + l.distance_m, 0);
      const time = mine.reduce((a, l) => a + l.moving_s, 0);
      const avg = dist ? time / (dist / 1000) : 0;
      return { target: t, laps: mine.length, avg, diff: avg - t };
    })
    .filter((g) => g.laps > 0);
  return { groups, lapTargets };
}

/** Colour for how far off target a pace is (seconds per km, positive = slower). */
export function diffColor(diff: number): string {
  const d = Math.abs(diff);
  return d <= 5 ? "text-lime-400" : d <= 12 ? "text-amber-400" : "text-rose-400";
}
