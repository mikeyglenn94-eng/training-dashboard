"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { COOKIE, safeEqual, sessionToken } from "@/lib/auth";
import { setSetting, sql } from "@/lib/db";
import { addDays, diffDays, isDay, weekStart } from "@/lib/dates";
import { KINDS } from "@/lib/sports";
import { syncStrava } from "@/lib/strava";
import { cleanExercises, cleanGroups, cleanOrder, cleanSkipped } from "@/lib/clean";
import type { Exercise } from "@/lib/data";

export async function login(form: FormData) {
  const password = String(form.get("password") ?? "");
  const expected = process.env.APP_PASSWORD;
  if (!expected || !safeEqual(password, expected)) redirect("/login?error=1");
  (await cookies()).set(COOKIE, await sessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect("/");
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
  await sql("INSERT INTO planned (day, kind, title, notes) VALUES ($1,$2,$3,$4)", [
    day, kind, title, str(form, "notes", 1000),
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
    await sql("UPDATE planned SET day=$1, kind=$2, title=$3, notes=$4 WHERE id=$5", [day, kind, title, notes, id]);
  } else {
    await sql("INSERT INTO planned (day, kind, title, notes) VALUES ($1,$2,$3,$4)", [day, kind, title, notes]);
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
  const rows = await sql(
    `SELECT * FROM planned WHERE id IN (${list.map((_, i) => `$${i + 1}`).join(",")}) ORDER BY day, id`,
    list,
  );
  if (!rows.length) return 0;
  // alignWeek keeps every session on the same weekday (Monday lands on Monday).
  const offset = alignWeek ? diffDays(weekStart(rows[0].day), weekStart(target)) : diffDays(rows[0].day, target);
  for (const r of rows) {
    await sql("INSERT INTO planned (day, kind, title, notes) VALUES ($1,$2,$3,$4)", [
      addDays(r.day, offset), r.kind, r.title, r.notes,
    ]);
  }
  revalidatePath("/", "layout");
  return rows.length;
}

/** Move one planned session to another day, taking any logged sets with it. */
export async function movePlanned(id: number, day: string) {
  if (!Number.isInteger(id) || !isDay(day)) return;
  await sql("UPDATE planned SET day = $1 WHERE id = $2", [day, id]);
  await sql("UPDATE strength_sessions SET day = $1 WHERE planned_id = $2", [day, id]);
  revalidatePath("/", "layout");
}

export async function deletePlannedMany(ids: number[]) {
  const list = cleanIds(ids);
  if (!list.length) return;
  await sql(`DELETE FROM planned WHERE id IN (${list.map((_, i) => `$${i + 1}`).join(",")})`, list);
  revalidatePath("/", "layout");
}

export async function deletePlanned(form: FormData) {
  await sql("DELETE FROM planned WHERE id = $1", [Number(form.get("id"))]);
  revalidatePath("/", "layout");
  // Deleting from a session's own page: go back to the calendar instead of the gone page.
  if (form.get("back")) redirect(safeBack(form));
}

export async function copyLastWeek(form: FormData) {
  const week = str(form, "week");
  if (!isDay(week)) return;
  const start = weekStart(week);
  const prev = addDays(start, -7);
  const rows = await sql("SELECT * FROM planned WHERE day >= $1 AND day < $2", [prev, start]);
  for (const r of rows) {
    const offset = Math.round((Date.parse(r.day) - Date.parse(prev)) / 86400000);
    await sql("INSERT INTO planned (day, kind, title, notes) VALUES ($1,$2,$3,$4)", [
      addDays(start, offset), r.kind, r.title, r.notes,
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
  const plannedId = Number(form.get("planned_id") || 0) || null;
  // Autosave may already have created the log for this planned session.
  if (!id && plannedId) {
    const [row] = await sql("SELECT id FROM strength_sessions WHERE planned_id = $1 ORDER BY id DESC LIMIT 1", [plannedId]);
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
    await sql("UPDATE strength_sessions SET day=$1, title=$2, notes=$3, exercises=$4, skipped=$5, ex_order=$6, ex_groups=$7 WHERE id=$8", [
      day, title, notes, exercises, skipped, order, groups, id,
    ]);
  } else if (exercises.length || notes) {
    await sql("INSERT INTO strength_sessions (day, title, notes, exercises, planned_id, skipped, ex_order, ex_groups) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [
      day, title, notes, exercises, plannedId, skipped, order, groups,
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
  // Never create a second log for the same planned session.
  if (!id && plannedId) {
    const [row] = await sql("SELECT id FROM strength_sessions WHERE planned_id = $1 ORDER BY id DESC LIMIT 1", [plannedId]);
    id = row?.id ?? 0;
  }
  if (id) {
    await sql("UPDATE strength_sessions SET day=$1, title=$2, notes=$3, exercises=$4, skipped=$5, ex_order=$6, ex_groups=$7 WHERE id=$8", [
      day, title, notes, exercises, skipped, order, groups, id,
    ]);
    return id;
  }
  // Nothing logged yet: don't create a log (it would tick the session off as done).
  if (!exercises.length && !notes) return null;
  const [row] = await sql(
    "INSERT INTO strength_sessions (day, title, notes, exercises, planned_id, skipped, ex_order, ex_groups) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
    [day, title, notes, exercises, plannedId, skipped, order, groups],
  );
  return row.id as number;
}

export async function deleteStrength(form: FormData) {
  await sql("DELETE FROM strength_sessions WHERE id = $1", [Number(form.get("id"))]);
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
    await sql("INSERT INTO settings (key, value) VALUES ('weekly_km_target', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [String(v)]);
  } else {
    await sql("DELETE FROM settings WHERE key = 'weekly_km_target'");
  }
  revalidatePath("/", "layout");
}

export async function disconnectStrava() {
  await sql("DELETE FROM settings WHERE key LIKE 'strava_%'");
  revalidatePath("/", "layout");
}

export async function saveGoalsAction(goals: string[]) {
  const { saveGoals } = await import("@/lib/insights");
  await saveGoals(Array.isArray(goals) ? goals.map(String) : []);
  revalidatePath("/progress");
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
  await sql("DELETE FROM settings WHERE key IN ('whoop_client_id','whoop_client_secret')");
  revalidatePath("/", "layout");
}

export async function disconnectWhoopAction() {
  const { disconnectWhoop } = await import("@/lib/whoop");
  await disconnectWhoop();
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
