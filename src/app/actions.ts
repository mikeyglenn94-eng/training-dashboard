"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { COOKIE, safeEqual, sessionToken } from "@/lib/auth";
import { deleteSetting, getSettingOf, setSetting, sql } from "@/lib/db";
import { OWNER_ID, isOwner, uid } from "@/lib/user";
import { addDays, diffDays, isDay, weekStart } from "@/lib/dates";
import { DAY_PLACES, togglePlace } from "@/lib/session-place";
import { KINDS } from "@/lib/sports";
import { syncStrava } from "@/lib/strava";
import { cleanExercises, cleanGroups, cleanOrder, cleanSkipped } from "@/lib/clean";
import type { Exercise } from "@/lib/data";

async function signIn(userId: number) {
  (await cookies()).set(COOKIE, await sessionToken(userId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export async function login(form: FormData) {
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  const password = String(form.get("password") ?? "");
  const [u] = await sql("SELECT id, pw FROM users WHERE email = $1", [email]);
  const { checkPassword } = await import("@/lib/password");
  if (!u || !(await checkPassword(password, u.pw))) redirect(`/login?error=1&email=${encodeURIComponent(email)}`);
  await signIn(u.id);
  redirect("/");
}

/** New account. Needs the invite code shown in the owner's Settings. */
export async function signup(form: FormData) {
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  const password = String(form.get("password") ?? "");
  const code = String(form.get("code") ?? "").trim();
  const back = (e: string) => redirect(`/signup?error=${e}&name=${encodeURIComponent(name)}&email=${encodeURIComponent(email)}`);
  const invite = await getSettingOf(OWNER_ID, "invite_code");
  if (!invite || !safeEqual(code.toUpperCase(), invite.toUpperCase())) back("code");
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) back("details");
  if (password.length < 8) back("password");
  const [taken] = await sql("SELECT id FROM users WHERE email = $1", [email]);
  if (taken) back("taken");
  const { hashPassword } = await import("@/lib/password");
  const [u] = await sql("INSERT INTO users (email, name, pw) VALUES ($1, $2, $3) RETURNING id", [email, name, await hashPassword(password)]);
  await signIn(u.id);
  redirect("/settings?welcome=1");
}

/** Owner only: make a new invite code (the old one stops working). */
export async function newInviteCode() {
  if (!(await isOwner())) return;
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => alphabet[b % alphabet.length]).join("");
  await setSetting("invite_code", code);
  revalidatePath("/settings");
}

export async function changePassword(form: FormData) {
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  const me = await uid();
  const [u] = await sql("SELECT pw FROM users WHERE id = $1", [me]);
  const { checkPassword, hashPassword } = await import("@/lib/password");
  if (!u || !(await checkPassword(current, u.pw))) redirect("/settings?pw=wrong#account");
  if (next.length < 8) redirect("/settings?pw=short#account");
  await sql("UPDATE users SET pw = $1 WHERE id = $2", [await hashPassword(next), me]);
  redirect("/settings?pw=changed#account");
}

export async function logout() {
  (await cookies()).delete(COOKIE);
  redirect("/login");
}

function str(form: FormData, key: string, max = 200) {
  return String(form.get(key) ?? "").trim().slice(0, max);
}

export async function addPlanned(form: FormData) {
  const day = str(form, "day");
  const kind = str(form, "kind");
  const title = str(form, "title") || KINDS.find((k) => k.id === kind)?.label || "Session";
  if (!isDay(day) || !KINDS.some((k) => k.id === kind)) return;
  await sql("INSERT INTO planned (day, kind, title, notes, user_id) VALUES ($1,$2,$3,$4,$5)", [
    day, kind, title, str(form, "notes", 1000), await uid(),
  ]);
  revalidatePath("/", "layout");
}

export async function savePlanned(form: FormData) {
  const id = Number(form.get("id") || 0);
  const day = str(form, "day");
  const kind = str(form, "kind");
  const title = str(form, "title") || KINDS.find((k) => k.id === kind)?.label || "Session";
  const notes = str(form, "notes", 4000);
  if (!isDay(day) || !KINDS.some((k) => k.id === kind)) return;
  if (id) {
    await sql("UPDATE planned SET day=$1, kind=$2, title=$3, notes=$4 WHERE id=$5 AND user_id=$6", [day, kind, title, notes, id, await uid()]);
  } else {
    await sql("INSERT INTO planned (day, kind, title, notes, user_id) VALUES ($1,$2,$3,$4,$5)", [day, kind, title, notes, await uid()]);
  }
  revalidatePath("/", "layout");
}

function cleanIds(ids: unknown): number[] {
  return Array.isArray(ids) ? ids.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500) : [];
}

/** Copy sessions so the earliest one lands on `target`, keeping the gaps between them. */
export async function pastePlanned(ids: number[], target: string, alignWeek = false): Promise<number> {
  const list = cleanIds(ids);
  if (!list.length || !isDay(target)) return 0;
  const me = await uid();
  const rows = await sql("SELECT * FROM planned WHERE id = ANY($1) AND user_id = $2 ORDER BY day, id", [list, me]);
  if (!rows.length) return 0;
  // alignWeek keeps every session on the same weekday (Monday lands on Monday).
  const offset = alignWeek ? diffDays(weekStart(rows[0].day), weekStart(target)) : diffDays(rows[0].day, target);
  for (const r of rows) {
    await sql("INSERT INTO planned (day, kind, title, notes, user_id) VALUES ($1,$2,$3,$4,$5)", [
      addDays(r.day, offset), r.kind, r.title, r.notes, me,
    ]);
  }
  revalidatePath("/", "layout");
  return rows.length;
}

/** Schedule's week: click Home or Third Space on a day and every one of that weekday follows, until changed. */
export async function toggleWeekdayPlace(day: string, place: string) {
  const p = DAY_PLACES.find((x) => x.id === place);
  if (!p || !isDay(day)) return;
  const { cleanPlan, saveUsual, whereBetween } = await import("@/lib/where");
  const [shown] = await whereBetween(day, day);
  await saveUsual(day, cleanPlan(togglePlace(shown.plan, p.id)));
  revalidatePath("/schedule");
}

/** Move one planned session to another day, taking any logged sets with it. */
export async function movePlanned(id: number, day: string) {
  if (!Number.isInteger(id) || !isDay(day)) return;
  const me = await uid();
  await sql("UPDATE planned SET day = $1 WHERE id = $2 AND user_id = $3", [day, id, me]);
  await sql("UPDATE strength_sessions SET day = $1 WHERE planned_id = $2 AND user_id = $3", [day, id, me]);
  revalidatePath("/", "layout");
}

export async function deletePlannedMany(ids: number[]) {
  const list = cleanIds(ids);
  if (!list.length) return;
  await sql("DELETE FROM planned WHERE id = ANY($1) AND user_id = $2", [list, await uid()]);
  revalidatePath("/", "layout");
}

export async function deletePlanned(form: FormData) {
  await sql("DELETE FROM planned WHERE id = $1 AND user_id = $2", [Number(form.get("id")), await uid()]);
  revalidatePath("/", "layout");
  // Deleting from a session's own page: go back to the calendar instead of the gone page.
  if (form.get("back")) redirect(safeBack(form));
}

export async function copyLastWeek(form: FormData) {
  const week = str(form, "week");
  if (!isDay(week)) return;
  const start = weekStart(week);
  const prev = addDays(start, -7);
  const me = await uid();
  const rows = await sql("SELECT * FROM planned WHERE day >= $1 AND day < $2 AND user_id = $3", [prev, start, me]);
  for (const r of rows) {
    const offset = Math.round((Date.parse(r.day) - Date.parse(prev)) / 86400000);
    await sql("INSERT INTO planned (day, kind, title, notes, user_id) VALUES ($1,$2,$3,$4,$5)", [
      addDays(start, offset), r.kind, r.title, r.notes, me,
    ]);
  }
  revalidatePath("/", "layout");
}



function safeBack(form: FormData) {
  const v = String(form.get("back") ?? "");
  return v.startsWith("/") && !v.startsWith("//") ? v : "/";
}

export async function saveStrength(form: FormData) {
  let id = Number(form.get("id") || 0);
  const me = await uid();
  const plannedId = Number(form.get("planned_id") || 0) || null;
  // Autosave may already have created the log for this planned session.
  if (!id && plannedId) {
    const [row] = await sql("SELECT id FROM strength_sessions WHERE planned_id = $1 AND user_id = $2 ORDER BY id DESC LIMIT 1", [plannedId, me]);
    id = row?.id ?? 0;
  }
  const day = str(form, "day");
  const title = str(form, "title") || "Strength";
  const notes = str(form, "notes", 2000);
  let exercises: Exercise[] = [];
  try {
    exercises = cleanExercises(JSON.parse(String(form.get("exercises") ?? "[]")));
  } catch {}
  let skipped: string[] = [];
  let order: string[] = [];
  let groups: Record<string, string> = {};
  try {
    skipped = cleanSkipped(JSON.parse(String(form.get("skipped") ?? "[]")));
    order = cleanOrder(JSON.parse(String(form.get("order") ?? "[]")));
    groups = cleanGroups(JSON.parse(String(form.get("groups") ?? "{}")));
  } catch {}
  if (!isDay(day)) return;
  if (id) {
    await sql("UPDATE strength_sessions SET day=$1, title=$2, notes=$3, exercises=$4, skipped=$5, ex_order=$6, ex_groups=$7 WHERE id=$8 AND user_id=$9", [
      day, title, notes, exercises, skipped, order, groups, id, me,
    ]);
  } else if (exercises.length || notes) {
    await sql("INSERT INTO strength_sessions (day, title, notes, exercises, planned_id, skipped, ex_order, ex_groups, user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
      day, title, notes, exercises, plannedId, skipped, order, groups, me,
    ]);
  }
  revalidatePath("/", "layout");
  redirect(safeBack(form));
}

/**
 * Autosave from the strength logger: saves in place and returns the row id, without
 * redirecting or refreshing the page (that would interrupt typing).
 */
export async function autosaveStrength(input: {
  id?: number;
  plannedId?: number;
  day: string;
  title: string;
  notes: string;
  exercises: unknown;
  skipped?: unknown;
  order?: unknown;
  groups?: unknown;
}): Promise<number | null> {
  const day = String(input.day ?? "");
  if (!isDay(day)) return null;
  const title = String(input.title ?? "").trim().slice(0, 200) || "Strength";
  const notes = String(input.notes ?? "").trim().slice(0, 2000);
  const exercises = cleanExercises(input.exercises);
  const skipped = cleanSkipped(input.skipped);
  const order = cleanOrder(input.order);
  const groups = cleanGroups(input.groups);
  const plannedId = Number(input.plannedId) || null;
  let id = Number(input.id) || 0;
  const me = await uid();
  // Never create a second log for the same planned session.
  if (!id && plannedId) {
    const [row] = await sql("SELECT id FROM strength_sessions WHERE planned_id = $1 AND user_id = $2 ORDER BY id DESC LIMIT 1", [plannedId, me]);
    id = row?.id ?? 0;
  }
  if (id) {
    const done = await sql("UPDATE strength_sessions SET day=$1, title=$2, notes=$3, exercises=$4, skipped=$5, ex_order=$6, ex_groups=$7 WHERE id=$8 AND user_id=$9 RETURNING id", [
      day, title, notes, exercises, skipped, order, groups, id, me,
    ]);
    return done.length ? id : null;
  }
  // Nothing logged yet: don't create a log (it would tick the session off as done).
  if (!exercises.length && !notes) return null;
  const [row] = await sql(
    "INSERT INTO strength_sessions (day, title, notes, exercises, planned_id, skipped, ex_order, ex_groups, user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
    [day, title, notes, exercises, plannedId, skipped, order, groups, me],
  );
  return row.id as number;
}

export async function deleteStrength(form: FormData) {
  await sql("DELETE FROM strength_sessions WHERE id = $1 AND user_id = $2", [Number(form.get("id")), await uid()]);
  revalidatePath("/", "layout");
  redirect(safeBack(form));
}

export async function syncNow() {
  try {
    await syncStrava();
  } catch (e) {
    console.error(e);
  }
  revalidatePath("/", "layout");
}

export async function saveRunTarget(form: FormData) {
  const v = parseFloat(String(form.get("km") ?? "").replace(",", "."));
  if (Number.isFinite(v) && v > 0 && v < 1000) {
    await setSetting("weekly_km_target", String(v));
  } else {
    await deleteSetting("weekly_km_target");
  }
  revalidatePath("/", "layout");
}

/** Daily nutrition goals, copied from MyFitnessPal. Needs all three. */
export async function saveNutritionGoalsAction(form: FormData) {
  const n = (k: string) => parseFloat(String(form.get(k) ?? "").replace(",", ""));
  const goals = { kcal: n("kcal"), protein: n("protein"), carbs: n("carbs") };
  const ok = goals.kcal >= 800 && goals.kcal <= 8000 && goals.protein >= 20 && goals.protein <= 500 && goals.carbs >= 20 && goals.carbs <= 1200;
  if (!ok) redirect("/settings?goals=check#nutrition");
  const { saveNutritionGoals } = await import("@/lib/food");
  await saveNutritionGoals(goals);
  revalidatePath("/", "layout");
  redirect("/settings?goals=saved#nutrition");
}

export async function disconnectStrava() {
  await sql("DELETE FROM settings WHERE user_id = $1 AND key LIKE 'strava_%' AND key NOT IN ('strava_client_id', 'strava_client_secret')", [await uid()]);
  revalidatePath("/", "layout");
}

export async function saveGoalsAction(goals: string[]) {
  const { saveGoals } = await import("@/lib/insights");
  await saveGoals(Array.isArray(goals) ? goals.map(String) : []);
  revalidatePath("/trends");
}

export async function saveWhoopKeys(form: FormData) {
  const id = String(form.get("client_id") ?? "").trim().slice(0, 200);
  const secret = String(form.get("client_secret") ?? "").trim().slice(0, 300);
  if (!id || !secret) redirect("/settings?whoop=missing");
  await setSetting("whoop_client_id", id);
  await setSetting("whoop_client_secret", secret);
  revalidatePath("/settings");
  redirect("/settings?whoop=keys");
}

export async function clearWhoopKeys() {
  const { disconnectWhoop } = await import("@/lib/whoop");
  await disconnectWhoop();
  await deleteSetting("whoop_client_id", "whoop_client_secret");
  revalidatePath("/", "layout");
}

export async function disconnectWhoopAction() {
  const { disconnectWhoop } = await import("@/lib/whoop");
  await disconnectWhoop();
  revalidatePath("/", "layout");
}

/** The refresh button on Home: check Strava and WHOOP now, whatever the time since the last check. */
export async function refreshData() {
  const { syncIfStale } = await import("@/lib/strava");
  const { syncWhoopIfStale } = await import("@/lib/whoop");
  const { syncFoodIfStale } = await import("@/lib/food");
  await Promise.all([syncIfStale(0), syncWhoopIfStale(0), syncFoodIfStale(0).catch((e) => console.error("[food sync]", e))]);
  revalidatePath("/", "layout");
}

export async function syncWhoopNow() {
  const { syncWhoop } = await import("@/lib/whoop");
  try {
    await syncWhoop();
  } catch (e) {
    console.error("[whoop sync]", e);
  }
  revalidatePath("/", "layout");
}

export async function saveStravaKeys(form: FormData) {
  const id = String(form.get("client_id") ?? "").trim().slice(0, 50);
  const secret = String(form.get("client_secret") ?? "").trim().slice(0, 200);
  if (!/^\d+$/.test(id) || !secret) redirect("/settings?strava=missing#strava");
  await setSetting("strava_client_id", id);
  await setSetting("strava_client_secret", secret);
  revalidatePath("/settings");
  redirect("/settings?strava=keys#strava");
}

export async function clearStravaKeys() {
  await sql("DELETE FROM settings WHERE user_id = $1 AND key LIKE 'strava_%'", [await uid()]);
  revalidatePath("/", "layout");
}

/** A private link for the person's own Claude app (the connector), shown once in Settings. */
export async function makeConnectorKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const key = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  await setSetting("mcp_key", key);
  revalidatePath("/settings");
  redirect("/settings?claude=new#claude");
}

export async function removeConnectorKey() {
  await deleteSetting("mcp_key");
  revalidatePath("/settings");
}

/** His own score for a session: 1–5, ate before, a note (only the fields given are changed). */
export async function saveScoreAction(key: string, day: string, kind: string, fields: { self?: number | null; ateBefore?: boolean | null; note?: string }) {
  const { saveSelf } = await import("@/lib/score");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !["run", "strength"].includes(kind)) throw new Error("bad session");
  await saveSelf(key, day, kind, fields);
}

/** Home: put the listed sessions away without scoring them. */
export async function dismissScoresAction(keys: unknown) {
  const list = (Array.isArray(keys) ? keys : []).map(String).filter((k) => /^[psm]\d+$/.test(k)).slice(0, 30);
  if (!list.length) return;
  const { dismissScores } = await import("@/lib/score");
  await dismissScores(list);
  revalidatePath("/");
}

/** "Where" on the Schedule: one date's plan, or the usual plan for that weekday. */
export async function saveWhereAction(day: string, plan: unknown, scope: "day" | "usual" | "reset") {
  const { cleanPlan, saveDay, saveUsual } = await import("@/lib/where");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("bad day");
  const p = cleanPlan(plan);
  if (scope === "usual") await saveUsual(day, p);
  else await saveDay(day, p, scope === "reset");
  revalidatePath("/schedule");
}
