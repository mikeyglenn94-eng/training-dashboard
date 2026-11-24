import { sql } from "./db";
import { sportToKind, type Kind } from "./sports";

export type SetEntry = { weight: number | null; reps: number | null };
export type Exercise = { name: string; sets: SetEntry[] };

export type Activity = {
  id: string;
  source: "strava" | "manual";
  kind: Kind;
  day: string;
  name: string;
  sport: string;
  distance_m: number;
  moving_s: number;
  elevation_m: number;
  avg_hr: number | null;
  exercises?: Exercise[];
  notes?: string;
  plannedId?: number | null;
};

export type Planned = { id: number; day: string; kind: Kind; title: string; notes: string };

export async function activitiesBetween(from: string, to: string): Promise<Activity[]> {
  const cardio = await sql(
    "SELECT * FROM activities WHERE day >= $1 AND day <= $2 ORDER BY start_epoch DESC",
    [from, to],
  );
  const lifts = await sql(
    "SELECT * FROM strength_sessions WHERE day >= $1 AND day <= $2 ORDER BY day DESC, id DESC",
    [from, to],
  );
  const a: Activity[] = cardio.map((r) => ({
    id: `s${r.id}`,
    source: "strava",
    kind: sportToKind(r.sport),
    day: r.day,
    name: r.name,
    sport: r.sport,
    distance_m: Number(r.distance_m),
    moving_s: Number(r.moving_s),
    elevation_m: Number(r.elevation_m),
    avg_hr: r.avg_hr == null ? null : Number(r.avg_hr),
  }));
  const b: Activity[] = lifts.map((r) => ({
    id: `m${r.id}`,
    source: "manual",
    kind: "strength",
    day: r.day,
    name: r.title,
    sport: "Strength",
    distance_m: 0,
    moving_s: 0,
    elevation_m: 0,
    avg_hr: null,
    exercises: typeof r.exercises === "string" ? JSON.parse(r.exercises) : r.exercises,
    notes: r.notes,
    plannedId: r.planned_id ?? null,
  }));
  return [...a, ...b].sort((x, y) => (x.day < y.day ? 1 : x.day > y.day ? -1 : 0));
}

export async function plannedBetween(from: string, to: string): Promise<Planned[]> {
  const rows = await sql("SELECT * FROM planned WHERE day >= $1 AND day <= $2 ORDER BY day, id", [from, to]);
  return rows as Planned[];
}

/** A planned session counts as done if something of the same kind happened that day. */
export function isDone(p: Planned, acts: Activity[]): boolean {
  return acts.some((a) => a.day === p.day && (a.kind === p.kind || p.kind === "other"));
}

export function tonnage(ex: Exercise[] = []): number {
  return ex.reduce(
    (t, e) => t + e.sets.reduce((s, x) => s + (x.weight ?? 0) * (x.reps ?? 0), 0),
    0,
  );
}

export async function exerciseNames(): Promise<string[]> {
  const rows = await sql(
    "SELECT DISTINCT e->>'name' AS name FROM strength_sessions, jsonb_array_elements(exercises) e ORDER BY 1",
  );
  return rows.map((r) => r.name).filter(Boolean);
}

/** The most recent sets logged for each exercise, for "last time" hints. */
export async function lastSets(): Promise<Record<string, { day: string; sets: SetEntry[] }>> {
  const rows = await sql("SELECT day, exercises FROM strength_sessions ORDER BY day DESC, id DESC LIMIT 60");
  const out: Record<string, { day: string; sets: SetEntry[] }> = {};
  for (const r of rows) {
    const ex: Exercise[] = typeof r.exercises === "string" ? JSON.parse(r.exercises) : r.exercises;
    for (const e of ex) {
      const k = e.name.trim().toLowerCase();
      if (k && !out[k]) out[k] = { day: r.day, sets: e.sets };
    }
  }
  return out;
}
