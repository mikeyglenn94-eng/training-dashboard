import { mainSets, setText } from "./sets";
import { sql } from "./db";
import type { Exercise } from "./data";
import { uid } from "./user";

export type Point = { day: string; weight: number; reps: number; e1rm: number; sets: string };
export type Lift = { key: string; name: string; points: Point[]; best: Point; last: Point };

/** Estimated one-rep max (Epley). Sets over 12 reps are not used for it. */
export function e1rm(w: number, r: number) {
  return r <= 1 ? w : w * (1 + r / 30);
}

/**
 * The main compound lifts. Variations with a machine, dumbbells or one leg are left out,
 * e.g. "Box squat" counts but "Bulgarian split squat (Smith)" does not.
 */
export function isCompound(name: string): boolean {
  const n = name.toLowerCase();
  if (/smith|dumbbell|\bdb\b|machine|split|bulgarian|goblet|hack|lunge|single|one arm|1 arm|kettlebell/.test(n)) return false;
  return (
    /squat/.test(n) ||
    /bench( press)?\b/.test(n) ||
    /dead\s?lift/.test(n) ||
    /(overhead|military|strict|push)\s*press|\bohp\b/.test(n) ||
    /weighted\s*(pull|chin)/.test(n) ||
    /(barbell|pendlay|bent over)\s*row/.test(n)
  );
}

/** Every exercise with its best set from each session, oldest first. */
export async function liftHistory(): Promise<Lift[]> {
  const rows = await sql("SELECT day, exercises FROM strength_sessions WHERE user_id = $1 ORDER BY day, id", [await uid()]);
  const map = new Map<string, Lift>();
  for (const r of rows) {
    const ex: Exercise[] = typeof r.exercises === "string" ? JSON.parse(r.exercises) : r.exercises;
    for (const e of ex ?? []) {
      const key = e.name.trim().toLowerCase();
      const good = mainSets(e.sets).filter((s) => (s.weight ?? 0) > 0 && (s.reps ?? 0) > 0 && (s.reps ?? 0) <= 12);
      if (!key || !good.length || !isCompound(e.name)) continue;
      const top = good.reduce((a, b) => (e1rm(b.weight!, b.reps!) > e1rm(a.weight!, a.reps!) ? b : a));
      const point: Point = {
        day: r.day,
        weight: top.weight!,
        reps: top.reps!,
        e1rm: e1rm(top.weight!, top.reps!),
        sets: setText(e.sets),
      };
      const lift = map.get(key) ?? { key, name: e.name.trim(), points: [], best: point, last: point };
      // Two sessions on one day: keep the better one.
      const same = lift.points.findIndex((p) => p.day === point.day);
      if (same >= 0) {
        if (lift.points[same].e1rm < point.e1rm) lift.points[same] = point;
      } else lift.points.push(point);
      lift.last = lift.points[lift.points.length - 1];
      lift.best = lift.points.reduce((a, b) => (b.e1rm > a.e1rm ? b : a));
      map.set(key, lift);
    }
  }
  return [...map.values()].sort((a, b) => (a.last.day < b.last.day ? 1 : a.last.day > b.last.day ? -1 : 0));
}
