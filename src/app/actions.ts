"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { COOKIE, safeEqual, sessionToken } from "@/lib/auth";
import { sql } from "@/lib/db";
import { addDays, isDay, weekStart } from "@/lib/dates";
import { KINDS } from "@/lib/sports";
import { syncStrava } from "@/lib/strava";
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

export async function deletePlanned(form: FormData) {
  await sql("DELETE FROM planned WHERE id = $1", [Number(form.get("id"))]);
  revalidatePath("/", "layout");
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

function cleanExercises(raw: unknown): Exercise[] {
  if (!Array.isArray(raw)) return [];
  const num = (v: unknown) => {
    const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
    return Number.isFinite(n) && n >= 0 && n < 10000 ? n : null;
  };
  return raw
    .map((e) => ({
      name: String(e?.name ?? "").trim().slice(0, 80),
      sets: (Array.isArray(e?.sets) ? e.sets : [])
        .map((s: { weight?: unknown; reps?: unknown }) => ({ weight: num(s?.weight), reps: num(s?.reps) }))
        .filter((s: { weight: number | null; reps: number | null }) => s.weight !== null || s.reps !== null)
        .slice(0, 30),
    }))
    .filter((e) => e.name && e.sets.length)
    .slice(0, 30);
}

export async function saveStrength(form: FormData) {
  const id = Number(form.get("id") || 0);
  const day = str(form, "day");
  const title = str(form, "title") || "Strength";
  const notes = str(form, "notes", 2000);
  let exercises: Exercise[] = [];
  try {
    exercises = cleanExercises(JSON.parse(String(form.get("exercises") ?? "[]")));
  } catch {}
  if (!isDay(day)) return;
  if (id) {
    await sql("UPDATE strength_sessions SET day=$1, title=$2, notes=$3, exercises=$4 WHERE id=$5", [
      day, title, notes, JSON.stringify(exercises), id,
    ]);
  } else {
    await sql("INSERT INTO strength_sessions (day, title, notes, exercises) VALUES ($1,$2,$3,$4)", [
      day, title, notes, JSON.stringify(exercises),
    ]);
  }
  revalidatePath("/", "layout");
  redirect("/lifts");
}

export async function deleteStrength(form: FormData) {
  await sql("DELETE FROM strength_sessions WHERE id = $1", [Number(form.get("id"))]);
  revalidatePath("/", "layout");
  redirect("/lifts");
}

export async function syncNow() {
  try {
    await syncStrava();
  } catch (e) {
    console.error(e);
  }
  revalidatePath("/", "layout");
}

export async function disconnectStrava() {
  await sql("DELETE FROM settings WHERE key LIKE 'strava_%'");
  revalidatePath("/", "layout");
}
