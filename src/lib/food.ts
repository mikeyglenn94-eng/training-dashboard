/**
 * Food from MyFitnessPal (or any food app AthleteData reads), stored in `food`, one row per
 * logged entry. Mikey logs in MyFitnessPal (mostly its photo feature); the app only shows the
 * bigger picture. AthleteData polls MyFitnessPal about hourly, so syncing more often than every
 * 20 minutes gains nothing. MyFitnessPal gives a meal slot, not the time eaten.
 */
import { sql, getSetting, setSetting } from "@/lib/db";
import { TZ, addDays, today } from "@/lib/dates";
import { athleteDataReady, callAthleteData } from "@/lib/athletedata";
import { uid } from "@/lib/user";
import { sortNewFoods } from "@/lib/food-kinds";
import { foodScore, goalsOn, withGoals, type FoodLevel, type FoodScore, type Goals, type GoalsFrom } from "@/lib/food-score";

type Entry = {
  source?: string;
  mealType?: string | null;
  description?: string;
  date?: string;
  calories?: number | null;
  proteinGrams?: number | null;
  carbsGrams?: number | null;
  fatGrams?: number | null;
  fiberGrams?: number | null;
  sugarGrams?: number | null;
  whole_day_total?: boolean;
  pre_logged?: boolean;
};

const STALE_MS = 20 * 60 * 1000;
/** Each sync re-reads the last week, so edits and deletions in MyFitnessPal come through. */
const RECHECK_DAYS = 7;
const FIRST_DAYS = 400;

const num = (v: number | null | undefined) => (typeof v === "number" && isFinite(v) ? v : null);

export async function syncFoodIfStale(ms = STALE_MS) {
  if (!(await athleteDataReady())) return 0;
  const last = Number((await getSetting("food_synced_at")) ?? 0);
  if (Date.now() - last < ms) return 0;
  return syncFood();
}

export async function syncFood(): Promise<number> {
  if (!(await athleteDataReady())) return 0;
  const first = !(await getSetting("food_backfilled"));
  await setSetting("food_synced_at", String(Date.now()));
  const me = await uid();
  const end = today();
  const start = addDays(end, -(first ? FIRST_DAYS : RECHECK_DAYS));

  // Pages of whole days, newest first.
  const entries: Entry[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 40; page++) {
    const out = await callAthleteData<{ entries?: Entry[]; next_cursor?: string }>("food_log_get", {
      start_date: start,
      end_date: end,
      limit: 1000,
      timezone: TZ,
      ...(cursor ? { cursor } : {}),
    });
    entries.push(...(out.entries ?? []));
    cursor = out.next_cursor;
    if (!cursor) break;
  }

  // Replace the whole window: an entry deleted in MyFitnessPal disappears here too.
  await sql("DELETE FROM food WHERE user_id = $1 AND day >= $2 AND day <= $3", [me, start, end]);
  let saved = 0;
  for (const e of entries) {
    if (!e.date || e.pre_logged || e.date < start || e.date > end) continue;
    await sql(
      `INSERT INTO food (user_id, day, meal, name, source, whole_day, kcal, protein_g, carbs_g, fat_g, fibre_g, sugar_g)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        me,
        e.date,
        e.mealType ?? null,
        cleanName(e.description ?? "", e.mealType),
        e.source ?? "",
        !!e.whole_day_total,
        num(e.calories),
        num(e.proteinGrams),
        num(e.carbsGrams),
        num(e.fatGrams),
        num(e.fiberGrams),
        num(e.sugarGrams),
      ],
    );
    saved++;
  }
  if (first) await setSetting("food_backfilled", "1");
  await sortNewFoods().catch((e) => console.error("[food sorting]", e));
  return saved;
}

/** MyFitnessPal names an entry "Breakfast - Grape Tree - Omega Seed Mix": drop the meal. */
function cleanName(s: string, meal?: string | null) {
  const t = s.trim();
  if (meal && t.toLowerCase().startsWith(meal.toLowerCase() + " - ")) return t.slice(meal.length + 3);
  if (t.toLowerCase().startsWith("snacks - ")) return t.slice(9);
  return t;
}

export type FoodItem = { meal: string | null; name: string; kcal: number | null };

/**
 * One day of food. `status`: "logged" looks like a whole day (1,500 kcal or more, across at least
 * two meals, or a whole-day total), "partly" has something but not a whole day, "none" nothing.
 */
export type FoodDay = {
  day: string;
  kcal: number;
  meals: number;
  status: "logged" | "partly" | "none";
  /** Nutrition score, 0–10. Only for logged days whose foods have been sorted, once goals are set. */
  quality: FoodScore | null;
  items: FoodItem[];
};

export const FULL_DAY_KCAL = 1500;

/** Daily goals, as set in MyFitnessPal and typed into Settings (setting `nutrition_goals`). */
export async function nutritionGoals(): Promise<GoalsFrom[]> {
  const raw = await getSetting("nutrition_goals");
  return raw ? (JSON.parse(raw) as GoalsFrom[]) : [];
}

export async function saveNutritionGoals(goals: Goals) {
  await setSetting("nutrition_goals", JSON.stringify(withGoals(await nutritionGoals(), today(), goals)));
}

/** Every day from `from` to `to` (inclusive), with nothing-logged days included. */
export async function foodDays(from: string, to: string): Promise<FoodDay[]> {
  const goalList = await nutritionGoals();
  const rows = await sql(
    `SELECT f.day, f.meal, f.name, f.whole_day, f.kcal, f.protein_g, f.carbs_g, k.level
     FROM food f LEFT JOIN food_kinds k ON k.name = f.name
     WHERE f.user_id = $1 AND f.day >= $2 AND f.day <= $3 ORDER BY f.day, f.id`,
    [await uid(), from, to],
  );
  const byDay = new Map<string, typeof rows>();
  for (const r of rows) byDay.set(r.day, [...(byDay.get(r.day) ?? []), r]);
  const out: FoodDay[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const all = byDay.get(d) ?? [];
    // A whole-day total only counts when there are no separate meals that day.
    const meals = all.filter((r) => !r.whole_day);
    const use = meals.length ? meals : all;
    const sum = (k: string) => use.reduce((t, r) => t + (Number(r[k]) || 0), 0);
    const kcal = sum("kcal");
    const goals = goalsOn(goalList, d);
    const mealCount = new Set(meals.map((r) => r.meal ?? "other")).size;
    // MyFitnessPal also sends vitamin-only totals with no calories: those aren't a logged day.
    const whole = !meals.length && kcal > 0;
    const status = !use.length || (!meals.length && !kcal) ? "none" : whole || (kcal >= FULL_DAY_KCAL && mealCount >= 2) ? "logged" : "partly";
    out.push({
      day: d,
      kcal,
      meals: mealCount,
      status,
      quality:
        goals && status === "logged" && meals.length
          ? foodScore(
              { kcal, protein: sum("protein_g"), carbs: sum("carbs_g") },
              goals,
              meals.map((r) => ({
                name: r.name,
                kcal: r.kcal == null ? null : Number(r.kcal),
                level: (r.level as FoodLevel | null) ?? null,
              })),
            )
          : null,
      items: (status === "none" ? [] : use).map((r) => ({
        meal: r.meal,
        name: r.name,
        kcal: r.kcal == null ? null : Number(r.kcal),
      })),
    });
  }
  return out;
}

/** True once any food has ever been saved (so tiles can stay hidden for people without it). */
export async function hasFood(): Promise<boolean> {
  const [r] = await sql("SELECT 1 AS x FROM food WHERE user_id = $1 LIMIT 1", [await uid()]);
  return !!r;
}
