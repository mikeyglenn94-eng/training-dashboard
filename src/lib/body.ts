/**
 * Weight and body composition from Mikey's Garmin Index scale (through AthleteData), stored in
 * `body`. Synced when the Weight page opens (if older than 3 hours) and by the daily cron.
 */
import { sql, getSetting, setSetting } from "@/lib/db";
import { addDays, diffDays, today } from "@/lib/dates";
import { athleteDataReady, callAthleteData } from "@/lib/athletedata";
import { uid } from "@/lib/user";

type GarminBody = {
  summaryId: string;
  measurementTimeInSeconds: number;
  measurementTimeOffsetInSeconds?: number;
  weightInGrams?: number;
  bodyFatInPercent?: number;
  muscleMassInGrams?: number;
  boneMassInGrams?: number;
  bodyWaterInPercent?: number;
  bodyMassIndex?: number;
};

const STALE_MS = 10 * 60 * 1000; // a fresh weigh-in shows within 10 min of opening the page
const FIRST = "2015-01-01";
/** A reading of 0 means the scale didn't measure it (e.g. weighed in socks). */
const pos = (v: number | undefined, div = 1) => (v && v > 0 ? Math.round((v / div) * 100) / 100 : null);

export async function syncBody(force = false): Promise<number> {
  if (!(await athleteDataReady())) return 0;
  const last = Number((await getSetting("body_synced_at")) ?? 0);
  if (!force && Date.now() - last < STALE_MS) return 0;
  await setSetting("body_synced_at", String(Date.now()));
  const me = await uid();
  const [row] = await sql("SELECT max(day) AS day FROM body WHERE user_id = $1", [me]);
  const start = row?.day ? addDays(row.day, -7) : FIRST;
  let end = addDays(today(), 1);
  let saved = 0;
  // Newest first, up to 500 a call; page backwards if a call was full.
  for (let page = 0; page < 20; page++) {
    const out = await callAthleteData<{ records?: GarminBody[] }>("garmin_get_body_composition", { start_date: start, end_date: end, limit: 500 });
    const recs = (out.records ?? []).filter((r) => r.summaryId && r.measurementTimeInSeconds && r.weightInGrams);
    for (const r of recs) {
      const local = r.measurementTimeInSeconds + (r.measurementTimeOffsetInSeconds ?? 0);
      await sql(
        `INSERT INTO body (id, day, at, weight_kg, fat_pct, muscle_kg, bone_kg, water_pct, bmi, user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO UPDATE SET day=EXCLUDED.day, at=EXCLUDED.at, weight_kg=EXCLUDED.weight_kg, fat_pct=EXCLUDED.fat_pct,
           muscle_kg=EXCLUDED.muscle_kg, bone_kg=EXCLUDED.bone_kg, water_pct=EXCLUDED.water_pct, bmi=EXCLUDED.bmi`,
        [
          r.summaryId,
          new Date(local * 1000).toISOString().slice(0, 10),
          r.measurementTimeInSeconds,
          pos(r.weightInGrams, 1000),
          pos(r.bodyFatInPercent),
          pos(r.muscleMassInGrams, 1000),
          pos(r.boneMassInGrams, 1000),
          pos(r.bodyWaterInPercent),
          pos(r.bodyMassIndex),
          me,
        ],
      );
      saved++;
    }
    if (recs.length < 500) break;
    const oldest = recs.reduce((m, r) => Math.min(m, r.measurementTimeInSeconds), Infinity);
    end = new Date(oldest * 1000).toISOString().slice(0, 10);
    if (end <= start) break;
  }
  return saved;
}

export type Reading = { day: string; weight: number; fat: number | null; muscle: number | null; water: number | null };
export type TrendPoint = Reading & { trend: number; fatTrend: number | null };

/**
 * One reading per day (the first of the day, usually the morning weigh-in) with a smoothed trend:
 * each day moves the trend 10% of the way to the scale (more after a gap), which irons out water
 * and food swings.
 */
export async function bodySeries(): Promise<TrendPoint[]> {
  const rows = await sql(
    "SELECT DISTINCT ON (day) day, weight_kg, fat_pct, muscle_kg, water_pct FROM body WHERE weight_kg IS NOT NULL AND user_id = $1 ORDER BY day, at",
    [await uid()],
  );
  const out: TrendPoint[] = [];
  for (const r of rows) {
    const prev = out[out.length - 1];
    const k = prev ? 1 - 0.9 ** Math.max(1, diffDays(prev.day, r.day)) : 1;
    const weight = Number(r.weight_kg);
    const fat = r.fat_pct == null ? null : Number(r.fat_pct);
    const fatBefore = prev ? [...out].reverse().find((p) => p.fatTrend != null)?.fatTrend ?? null : null;
    out.push({
      day: r.day,
      weight,
      fat,
      muscle: r.muscle_kg == null ? null : Number(r.muscle_kg),
      water: r.water_pct == null ? null : Number(r.water_pct),
      trend: prev ? prev.trend + k * (weight - prev.trend) : weight,
      fatTrend: fat == null ? (prev?.fatTrend ?? null) : fatBefore == null ? fat : fatBefore + k * (fat - fatBefore),
    });
  }
  return out;
}

/** The trend point on or just before a day (null if there's none). */
export function trendOn(series: TrendPoint[], day: string): TrendPoint | null {
  let hit: TrendPoint | null = null;
  for (const p of series) {
    if (p.day > day) break;
    hit = p;
  }
  return hit;
}

export const r1 = (n: number) => Math.round(n * 10) / 10;

/** One line about weight for Claude (review and chats). */
export function bodySummary(series: TrendPoint[]): string | null {
  const last = series.at(-1);
  if (!last) return null;
  const ago = (d: number) => trendOn(series, addDays(today(), -d));
  const parts = [`latest ${r1(last.weight)} kg on ${last.day}${last.fat != null ? `, ${r1(last.fat)}% body fat` : ""}`, `trend ${r1(last.trend)} kg`];
  for (const [d, name] of [[28, "4 weeks"], [84, "12 weeks"]] as const) {
    const p = ago(d);
    if (p && p !== last) parts.push(`${name} ago trend ${r1(p.trend)} kg${p.fatTrend != null ? ` / ${r1(p.fatTrend)}% fat` : ""}`);
  }
  return `Body (Garmin scale, ${series.length} weigh-ins since ${series[0].day}): ${parts.join("; ")}.`;
}
