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

/**
 * Distances written in one piece of text, in km. Understands "8km", "14k", "700m", "6-8k" (the
 * middle, 7) and "10 x 400m" (4). Paces ("4:20/km", "4:20-4:30min/km") and speeds ("11.4 km/h")
 * are not distances. `about` marks one written as "about/approx./~ 7km".
 */
function distances(text: string): { km: number; about: boolean }[] {
  const clean = text
    .replace(/\d+(?:\.\d+)?\s*km\s*\/\s*h/gi, " ")
    .replace(/\d{1,2}:\d{2}(?:\s*[-–]\s*\d{1,2}:\d{2})?(?:\s*min)?\s*(?:\/|per\s*)\s*km/gi, " ")
    .replace(/\d{1,2}:\d{2}/g, " ");
  const out: { km: number; about: boolean }[] = [];
  const re = /(about|approx\.?|approximately|~)?\s*(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?\s*(km|k|m)\b/gi;
  for (const m of clean.matchAll(re)) {
    const times = m[2] ? Number(m[2]) : 1;
    const each = m[4] ? (Number(m[3]) + Number(m[4])) / 2 : Number(m[3]);
    const km = (m[5].toLowerCase() === "m" ? each / 1000 : each) * times;
    if (km > 0 && km < 200) out.push({ km, about: !!m[1] });
  }
  return out;
}

const round = (km: number) => Math.round(km * 10) / 10;

/**
 * The planned distance of a run, in km, or null if the plan doesn't say.
 * 1. The title, if it has one ("Easy 8km", "Easy 6-8k", "... (about 7km)").
 * 2. A total written in the details ("approx. 10k total volume").
 * 3. Otherwise the details added up, line by line ("2k warm up / 6k @ 4:20 / 2k warm down" = 10).
 */
export function plannedKm(title: string, notes: string): number | null {
  const inTitle = distances(title);
  if (inTitle.length) {
    const about = inTitle.find((d) => d.about);
    return round(about ? about.km : inTitle.reduce((t, d) => t + d.km, 0));
  }
  const lines = notes.split(/\n/);
  const total = lines.filter((l) => /\btotal\b/i.test(l)).flatMap(distances);
  if (total.length) return round(Math.max(...total.map((d) => d.km)));
  const sum = lines.flatMap(distances).reduce((t, d) => t + d.km, 0);
  return sum > 0 ? round(sum) : null;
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
