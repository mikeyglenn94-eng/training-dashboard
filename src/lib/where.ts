/**
 * "Where" on the Schedule (Dec 2026): Mikey's high-level week, not sessions. Per day: rest day, or
 * where he'll be (Third Space, home...), roughly when, and any classes. A usual week
 * (settings `usual_week`, one plan per weekday, Mon = 0) fills every week; a day changed on its own
 * is stored in `day_plans` and wins. Places he has used are offered again (settings `places`).
 */
import { sql, getSetting, setSetting } from "@/lib/db";
import { addDays, diffDays, weekStart } from "@/lib/dates";
import { uid } from "@/lib/user";

export const WHENS = ["morning", "lunch", "evening", "any"] as const;
export type When = (typeof WHENS)[number];
export type Slot = { when: When; place: string; classes: string };
export type DayPlan = { rest: boolean; slots: Slot[]; note: string };
export type ShownDay = { day: string; plan: DayPlan | null; usual: boolean };

export const DEFAULT_PLACES = ["Third Space", "Home"];
export const EMPTY: DayPlan = { rest: false, slots: [], note: "" };

/** Keep only what the editor can produce (it comes from the browser). */
export function cleanPlan(p: unknown): DayPlan | null {
  if (!p || typeof p !== "object") return null;
  const o = p as Record<string, unknown>;
  const slots = (Array.isArray(o.slots) ? o.slots : [])
    .map((s) => {
      const x = (s ?? {}) as Record<string, unknown>;
      return {
        when: (WHENS as readonly string[]).includes(String(x.when)) ? (x.when as When) : "any",
        place: String(x.place ?? "").trim().slice(0, 60),
        classes: String(x.classes ?? "").trim().slice(0, 200),
      };
    })
    .filter((s) => s.place || s.classes)
    .slice(0, 4);
  const plan = { rest: !!o.rest, slots: o.rest ? [] : slots, note: String(o.note ?? "").trim().slice(0, 200) };
  return plan.rest || plan.slots.length || plan.note ? plan : null;
}

async function usualWeek(): Promise<(DayPlan | null)[]> {
  const raw = await getSetting("usual_week");
  const arr = raw ? (JSON.parse(raw) as unknown[]) : [];
  return Array.from({ length: 7 }, (_, i) => cleanPlan(arr[i]));
}

export async function places(): Promise<string[]> {
  const raw = await getSetting("places");
  return raw ? (JSON.parse(raw) as string[]) : DEFAULT_PLACES;
}

async function rememberPlaces(p: DayPlan | null) {
  if (!p) return;
  const have = await places();
  const add = p.slots.map((s) => s.place).filter((x) => x && !have.some((h) => h.toLowerCase() === x.toLowerCase()));
  if (add.length) await setSetting("places", JSON.stringify([...have, ...add].slice(0, 12)));
}

/** Each day from `from` to `to`: its own plan if changed, else the usual week's (`usual: true`). */
export async function whereBetween(from: string, to: string): Promise<ShownDay[]> {
  const [usual, rows] = await Promise.all([
    usualWeek(),
    sql("SELECT day, plan FROM day_plans WHERE user_id = $1 AND day >= $2 AND day <= $3", [await uid(), from, to]),
  ]);
  const own = new Map(rows.map((r) => [r.day as string, typeof r.plan === "string" ? JSON.parse(r.plan) : r.plan]));
  const out: ShownDay[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (own.has(d)) out.push({ day: d, plan: cleanPlan(own.get(d)), usual: false });
    else out.push({ day: d, plan: usual[diffDays(weekStart(d), d)], usual: true });
  }
  return out;
}

/** Change one date. `plan` null with `reset` goes back to the usual week; null without it = nothing that day. */
export async function saveDay(day: string, plan: DayPlan | null, reset = false) {
  const me = await uid();
  if (reset) {
    await sql("DELETE FROM day_plans WHERE user_id = $1 AND day = $2", [me, day]);
    return;
  }
  await sql(
    "INSERT INTO day_plans (user_id, day, plan) VALUES ($1,$2,$3) ON CONFLICT (user_id, day) DO UPDATE SET plan = EXCLUDED.plan",
    [me, day, plan ?? EMPTY],
  );
  await rememberPlaces(plan);
}

/** Make this the usual plan for a weekday (0 = Monday), and drop that date's own copy if it matches. */
export async function saveUsual(day: string, plan: DayPlan | null) {
  const usual = await usualWeek();
  usual[diffDays(weekStart(day), day)] = plan;
  await setSetting("usual_week", JSON.stringify(usual));
  await sql("DELETE FROM day_plans WHERE user_id = $1 AND day = $2", [await uid(), day]);
  await rememberPlaces(plan);
}
