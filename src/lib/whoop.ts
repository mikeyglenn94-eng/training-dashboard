/**
 * WHOOP: recovery, HRV, resting heart rate, sleep and strain, straight from WHOOP's own API (v2).
 * Mikey made his own app at developer-dashboard.whoop.com; its Client ID/Secret are pasted in Settings
 * (or set as WHOOP_CLIENT_ID / WHOOP_CLIENT_SECRET in Vercel). He connects once; tokens are refreshed
 * as needed (WHOOP refresh tokens rotate: each refresh gives a new one and the old one stops working).
 *
 * Stored one row per day in `whoop_days`. A day is the morning you woke up: that night's sleep, the
 * recovery WHOOP gave that morning, and the strain of the day that followed.
 */
import { deleteSetting, getSetting, setSetting, sql } from "./db";
import { isOwner, uid } from "./user";
import { addDays, today } from "./dates";
import type { Activity } from "./data";

export const WHOOP = process.env.WHOOP_API_BASE || "https://api.prod.whoop.com";
export const WHOOP_SCOPES = "offline read:recovery read:cycles read:sleep read:workout read:profile read:body_measurement";

export async function whoopKeys(): Promise<{ id: string; secret: string } | null> {
  // Env keys are the owner's; everyone else pastes their own WHOOP app's keys in Settings.
  const owner = await isOwner();
  const id = (owner && process.env.WHOOP_CLIENT_ID) || (await getSetting("whoop_client_id"));
  const secret = (owner && process.env.WHOOP_CLIENT_SECRET) || (await getSetting("whoop_client_secret"));
  return id && secret ? { id, secret } : null;
}

export async function whoopConnected() {
  return Boolean(await getSetting("whoop_refresh_token"));
}

type TokenResponse = { access_token: string; refresh_token?: string; expires_in?: number };

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const keys = await whoopKeys();
  if (!keys) throw new Error("WHOOP keys are not set");
  const fields = { client_id: keys.id, client_secret: keys.secret, ...body };
  const url = `${WHOOP}/oauth/oauth2/token`;
  let res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
    cache: "no-store",
  });
  // WHOOP's docs show a JSON body for refreshing; try that too if the form is refused.
  if (res.status === 400 || res.status === 415) {
    const first = await res.text();
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields), cache: "no-store" });
    if (!res.ok) throw new Error(`WHOOP token error ${res.status}: ${await res.text()} (form: ${first})`);
  }
  if (!res.ok) throw new Error(`WHOOP token error ${res.status}: ${await res.text()}`);
  return res.json();
}

async function saveTokens(t: TokenResponse) {
  await setSetting("whoop_access_token", t.access_token);
  if (t.refresh_token) await setSetting("whoop_refresh_token", t.refresh_token);
  await setSetting("whoop_expires_at", String(Math.floor(Date.now() / 1000) + (t.expires_in ?? 3600)));
}

export async function exchangeWhoopCode(code: string, redirectUri: string) {
  await saveTokens(await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri }));
}

// One refresh at a time: a second refresh with the same token would fail (it's been replaced).
// Per user: each person has their own WHOOP tokens.
const refreshing = new Map<number, Promise<string>>();

async function accessToken(force = false): Promise<string> {
  const expires = Number((await getSetting("whoop_expires_at")) ?? 0);
  const current = await getSetting("whoop_access_token");
  if (!force && current && expires > Date.now() / 1000 + 120) return current;
  const me = await uid();
  const running = refreshing.get(me);
  if (running) return running;
  const job = (async () => {
    const refresh = await getSetting("whoop_refresh_token");
    if (!refresh) throw new Error("WHOOP is not connected");
    try {
      const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: refresh, scope: "offline" });
      await saveTokens(t);
      return t.access_token;
    } catch (e) {
      // Another server (e.g. a second phone opening the app at the same moment) refreshed first and
      // replaced the refresh token: use the token it saved.
      if ((await getSetting("whoop_refresh_token")) !== refresh) {
        const saved = await getSetting("whoop_access_token");
        if (saved) return saved;
      }
      throw e;
    }
  })().finally(() => refreshing.delete(me));
  refreshing.set(me, job);
  return job;
}

async function get(path: string, params: Record<string, string>) {
  const url = `${WHOOP}/developer/v2${path}?${new URLSearchParams(params)}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${await accessToken(attempt > 0)}` }, cache: "no-store" });
    if (res.status === 401 && attempt === 0) continue; // token went stale early: refresh once and retry
    if (!res.ok) throw new Error(`WHOOP ${path} error ${res.status}: ${await res.text()}`);
    return res.json();
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rec = Record<string, any>;

/** Every record of a collection since `start` (WHOOP gives 25 at a time). */
async function all(path: string, start: string): Promise<Rec[]> {
  const out: Rec[] = [];
  let next = "";
  for (let page = 0; page < 80; page++) {
    const r = await get(path, { start, limit: "25", ...(next ? { nextToken: next } : {}) });
    out.push(...((r?.records ?? []) as Rec[]));
    next = r?.next_token ?? "";
    if (!next) break;
  }
  return out;
}

/** The local date of a WHOOP time, using its "+01:00"-style offset. */
export function localDay(iso: string, offset = "+00:00", plusHours = 0): string {
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(offset ?? "");
  const mins = m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  return new Date(Date.parse(iso) + (mins + plusHours * 60) * 60_000).toISOString().slice(0, 10);
}

export type WhoopDay = {
  day: string;
  recovery: number | null;
  hrv: number | null;
  rhr: number | null;
  spo2: number | null;
  skin_temp: number | null;
  sleep_s: number | null;
  in_bed_s: number | null;
  sleep_perf: number | null;
  sleep_eff: number | null;
  resp_rate: number | null;
  strain: number | null;
  /** Calories burned that whole day (WHOOP cycle energy). */
  kcal: number | null;
  /** Sleep stages, seconds. Deep = WHOOP's slow wave sleep. */
  light_s: number | null;
  deep_s: number | null;
  rem_s: number | null;
  awake_s: number | null;
  disturbances: number | null;
  /** How much sleep WHOOP said you needed that night. */
  sleep_need_s: number | null;
  sleep_consistency: number | null;
  /** Fell asleep / woke up, local minutes after midnight. */
  bed_min: number | null;
  wake_min: number | null;
};

/** Local minutes after midnight of an ISO time, in WHOOP's timezone offset. */
export function localMinutes(iso: string, offset = "+00:00"): number {
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(offset ?? "");
  const mins = m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  const d = new Date(Date.parse(iso) + mins * 60_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Turn WHOOP's sleeps, recoveries and cycles into one row per day. Pure, so it can be tested. */
export function toDays(sleeps: Rec[], recoveries: Rec[], cycles: Rec[]): WhoopDay[] {
  const days = new Map<string, WhoopDay>();
  const row = (day: string) => {
    let d = days.get(day);
    if (!d) {
      d = { day, recovery: null, hrv: null, rhr: null, spo2: null, skin_temp: null, sleep_s: null, in_bed_s: null, sleep_perf: null, sleep_eff: null, resp_rate: null, strain: null, kcal: null, light_s: null, deep_s: null, rem_s: null, awake_s: null, disturbances: null, sleep_need_s: null, sleep_consistency: null, bed_min: null, wake_min: null };
      days.set(day, d);
    }
    return d;
  };
  const sleepDay = new Map<string, string>();
  const cycleDay = new Map<number, string>();

  // Main sleeps (not naps): the day you woke up. If two, keep the longer.
  for (const s of sleeps) {
    if (s.nap || !s.end) continue;
    const day = localDay(s.end, s.timezone_offset);
    sleepDay.set(String(s.id), day);
    if (s.cycle_id != null) cycleDay.set(Number(s.cycle_id), day);
    const st = s.score_state === "SCORED" ? s.score?.stage_summary : null;
    if (!st) continue;
    const asleep = ((st.total_light_sleep_time_milli ?? 0) + (st.total_slow_wave_sleep_time_milli ?? 0) + (st.total_rem_sleep_time_milli ?? 0)) / 1000;
    const d = row(day);
    if (d.sleep_s != null && d.sleep_s >= asleep) continue;
    d.sleep_s = Math.round(asleep);
    d.in_bed_s = Math.round((st.total_in_bed_time_milli ?? 0) / 1000) || null;
    d.sleep_perf = num(s.score?.sleep_performance_percentage);
    d.sleep_eff = num(s.score?.sleep_efficiency_percentage);
    d.resp_rate = num(s.score?.respiratory_rate);
    const secs = (v: unknown) => (num(v) != null ? Math.round(num(v)! / 1000) : null);
    d.light_s = secs(st.total_light_sleep_time_milli);
    d.deep_s = secs(st.total_slow_wave_sleep_time_milli);
    d.rem_s = secs(st.total_rem_sleep_time_milli);
    d.awake_s = secs(st.total_awake_time_milli);
    d.disturbances = num(st.disturbance_count);
    const need = s.score?.sleep_needed;
    d.sleep_need_s = need
      ? Math.round(((need.baseline_milli ?? 0) + (need.need_from_sleep_debt_milli ?? 0) + (need.need_from_recent_strain_milli ?? 0) + (need.need_from_recent_nap_milli ?? 0)) / 1000) || null
      : null;
    d.sleep_consistency = num(s.score?.sleep_consistency_percentage);
    d.bed_min = s.start ? localMinutes(s.start, s.timezone_offset) : null;
    d.wake_min = localMinutes(s.end, s.timezone_offset);
  }

  for (const r of recoveries) {
    if (r.score_state !== "SCORED" || !r.score) continue;
    const day = sleepDay.get(String(r.sleep_id)) ?? cycleDay.get(Number(r.cycle_id));
    if (!day) continue;
    cycleDay.set(Number(r.cycle_id), day);
    const d = row(day);
    d.recovery = num(r.score.recovery_score);
    d.hrv = num(r.score.hrv_rmssd_milli);
    d.rhr = num(r.score.resting_heart_rate);
    d.spo2 = num(r.score.spo2_percentage);
    d.skin_temp = num(r.score.skin_temp_celsius);
  }

  // A cycle starts when you fall asleep, so its strain belongs to the day after that sleep.
  for (const c of cycles) {
    const strain = num(c.score?.strain);
    const kj = num(c.score?.kilojoule);
    if ((strain == null && kj == null) || !c.start) continue;
    const day = cycleDay.get(Number(c.id)) ?? localDay(c.start, c.timezone_offset, 12);
    if (strain != null) row(day).strain = strain;
    if (kj != null) row(day).kcal = Math.round(kj / 4.184);
  }
  return [...days.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
}

export type WhoopWorkout = {
  id: string;
  day: string;
  start: number;
  end: number;
  sport: string;
  strain: number | null;
  avg_hr: number | null;
  max_hr?: number | null;
  /** Energy in kilojoules (÷ 4.184 for kcal). */
  kj?: number | null;
  /** Seconds in heart-rate zones 0-5. */
  zones?: number[] | null;
};

const ZONE_KEYS = ["zero", "one", "two", "three", "four", "five"];

export function toWorkouts(recs: Rec[]): WhoopWorkout[] {
  return recs
    .filter((w) => w.id && w.start && w.end)
    .map((w) => ({
      id: String(w.id),
      day: localDay(w.start, w.timezone_offset),
      start: Math.floor(Date.parse(w.start) / 1000),
      end: Math.floor(Date.parse(w.end) / 1000),
      sport: String(w.sport_name ?? ""),
      strain: w.score_state === "SCORED" ? num(w.score?.strain) : null,
      avg_hr: w.score_state === "SCORED" ? num(w.score?.average_heart_rate) : null,
      max_hr: w.score_state === "SCORED" ? num(w.score?.max_heart_rate) : null,
      kj: w.score_state === "SCORED" ? num(w.score?.kilojoule) : null,
      zones:
        w.score_state === "SCORED" && w.score?.zone_durations
          ? ZONE_KEYS.map((k) => Math.round((num(w.score.zone_durations[`zone_${k}_milli`]) ?? 0) / 1000))
          : null,
    }));
}

export async function workoutsBetween(from: string, to: string): Promise<WhoopWorkout[]> {
  const rows = await sql("SELECT * FROM whoop_workouts WHERE day >= $1 AND day <= $2 AND user_id = $3 ORDER BY start_epoch", [from, to, await uid()]);
  return rows.map(rowToWorkout);
}

const rowToWorkout = (r: Record<string, unknown>): WhoopWorkout => ({
  id: String(r.id),
  day: String(r.day),
  start: Number(r.start_epoch),
  end: Number(r.end_epoch),
  sport: String(r.sport),
  strain: r.strain == null ? null : Number(r.strain),
  avg_hr: r.avg_hr == null ? null : Number(r.avg_hr),
  max_hr: r.max_hr == null ? null : Number(r.max_hr),
  kj: r.kj == null ? null : Number(r.kj),
  zones: typeof r.zones === "string" ? JSON.parse(r.zones) : ((r.zones as number[] | null) ?? null),
});

export async function whoopWorkout(id: string): Promise<WhoopWorkout | null> {
  const [r] = await sql("SELECT * FROM whoop_workouts WHERE id = $1 AND user_id = $2", [id, await uid()]);
  if (!r) return null;
  const w = rowToWorkout(r);
  if (w.zones) return w;
  // Saved before zones were kept (or before WHOOP scored it): ask WHOOP for this one workout again.
  try {
    const [fresh] = toWorkouts([await get(`/activity/workout/${encodeURIComponent(id)}`, {})]);
    if (fresh?.zones) {
      await sql("UPDATE whoop_workouts SET strain=$2, avg_hr=$3, max_hr=$4, kj=$5, zones=$6 WHERE id=$1 AND user_id=$7", [
        id, fresh.strain, fresh.avg_hr, fresh.max_hr ?? null, fresh.kj ?? null, fresh.zones, await uid(),
      ]);
      return { ...w, ...fresh, day: w.day };
    }
  } catch (e) {
    console.error("[whoop workout]", e);
  }
  return w;
}

/** Name for a WHOOP sport, e.g. "functional-fitness" → "Functional fitness". */
export const sportName = (sport: string) => {
  const t = sport.replace(/[-_]+/g, " ").trim().toLowerCase();
  return t ? t[0].toUpperCase() + t.slice(1) : "Workout";
};

/** WHOOP activities Mikey logs for a lifting session: Weightlifting, Powerlifting, Bodybuilding (and Strength Trainer). */
const LIFTING = /weight|powerlift|bodybuild|strength/i;
/** WHOOP activities that are a WOD-style workout (functional fitness, CrossFit, HIIT...). */
const WOD_SPORT = /functional|crossfit|hiit|high.?intensity|circuit|f45|boot.?camp|hyrox/i;

/**
 * Give each activity the strain of its WHOOP workout.
 * Strava activities: the WHOOP workout that overlaps it most in time (10 min slack either side).
 * Logged lifting sessions (no clock time): a lifting-type WHOOP activity that day (he logs these in WHOOP by
 * hand), one per session, earliest log with earliest WHOOP activity.
 * A Strava weights recording and the logged session for it may share the same WHOOP workout.
 */
export function attachStrain(acts: Activity[], workouts: WhoopWorkout[]): Activity[] {
  if (!workouts.length) return acts;
  const used = new Set<string>();
  const out = acts.map((a) => ({ ...a }));
  for (const a of out) {
    if (a.source !== "strava" || a.start == null) continue;
    const s = a.start - 600;
    const e = a.start + Math.max(a.moving_s, 60) + 600;
    let best: WhoopWorkout | null = null;
    let bestOverlap = 0;
    for (const w of workouts) {
      if (used.has(w.id)) continue;
      const overlap = Math.min(e, w.end) - Math.max(s, w.start);
      if (overlap > bestOverlap) [best, bestOverlap] = [w, overlap];
    }
    if (best) {
      used.add(best.id);
      a.strain = best.strain;
      a.whoopId = best.id;
    }
  }
  const liftUsed = new Set<string>();
  for (const a of [...out].reverse()) {
    if (a.source !== "manual") continue;
    const w = workouts.find((w) => w.day === a.day && LIFTING.test(w.sport) && !liftUsed.has(w.id));
    if (w) {
      liftUsed.add(w.id);
      a.strain = w.strain;
      a.whoopId = w.id;
    }
  }
  // WOD-style workouts logged in WHOOP with no Strava recording show up on their own (and count for a
  // planned WOD that day, see withWods).
  for (const w of workouts) {
    if (used.has(w.id) || !WOD_SPORT.test(w.sport)) continue;
    out.push({
      id: `x${w.id}`,
      source: "whoop",
      kind: "wod",
      day: w.day,
      name: sportName(w.sport),
      sport: sportName(w.sport),
      distance_m: 0,
      moving_s: Math.max(0, w.end - w.start),
      elevation_m: 0,
      avg_hr: w.avg_hr,
      start: w.start,
      strain: w.strain,
      whoopId: w.id,
    });
  }
  return out.sort((x, y) => (x.day < y.day ? 1 : x.day > y.day ? -1 : (y.start ?? 0) - (x.start ?? 0)));
}

/** Pull new WHOOP data. Returns how many days were saved. */
export async function syncWhoop(): Promise<number> {
  const me = await uid();
  const last = Number((await getSetting("whoop_last_sync")) ?? 0);
  // First time: the last 6 months. After that: 4 days back, so late scores and edits are picked up.
  const start = last ? new Date(last - 4 * 86400_000).toISOString() : `${addDays(today(), -180)}T00:00:00.000Z`;
  // Heart-rate zones were added later: fetch 6 months of workouts once more to fill them in.
  const zonesDone = (await getSetting("whoop_workouts_v")) === "2";
  // Daily calories (v2) and sleep stages (v3) were added later: fetch 6 months of days once more.
  const kcalDone = (await getSetting("whoop_days_v")) === "3";
  const [sleeps, recoveries, cycles, workouts] = await Promise.all([
    all("/activity/sleep", kcalDone ? start : `${addDays(today(), -180)}T00:00:00.000Z`),
    all("/recovery", kcalDone ? start : `${addDays(today(), -180)}T00:00:00.000Z`),
    all("/cycle", kcalDone ? start : `${addDays(today(), -180)}T00:00:00.000Z`),
    all("/activity/workout", zonesDone ? start : `${addDays(today(), -180)}T00:00:00.000Z`),
  ]);
  for (const w of toWorkouts(workouts)) {
    await sql(
      `INSERT INTO whoop_workouts (id, day, start_epoch, end_epoch, sport, strain, avg_hr, max_hr, kj, zones, user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (id) DO UPDATE SET day=EXCLUDED.day, start_epoch=EXCLUDED.start_epoch, end_epoch=EXCLUDED.end_epoch,
         sport=EXCLUDED.sport, strain=EXCLUDED.strain, avg_hr=EXCLUDED.avg_hr, max_hr=EXCLUDED.max_hr, kj=EXCLUDED.kj, zones=EXCLUDED.zones
       WHERE whoop_workouts.user_id = EXCLUDED.user_id`,
      [w.id, w.day, w.start, w.end, w.sport, w.strain, w.avg_hr, w.max_hr ?? null, w.kj ?? null, w.zones ?? null, me],
    );
  }
  const days = toDays(sleeps, recoveries, cycles);
  for (const d of days) {
    await sql(
      `INSERT INTO whoop_days (user_id, day, recovery, hrv, rhr, spo2, skin_temp, sleep_s, in_bed_s, sleep_perf, sleep_eff, resp_rate, strain, kcal,
         light_s, deep_s, rem_s, awake_s, disturbances, sleep_need_s, sleep_consistency, bed_min, wake_min, updated_at)
       VALUES ($23,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22, now())
       ON CONFLICT (user_id, day) DO UPDATE SET
         recovery = COALESCE(EXCLUDED.recovery, whoop_days.recovery), hrv = COALESCE(EXCLUDED.hrv, whoop_days.hrv),
         rhr = COALESCE(EXCLUDED.rhr, whoop_days.rhr), spo2 = COALESCE(EXCLUDED.spo2, whoop_days.spo2),
         skin_temp = COALESCE(EXCLUDED.skin_temp, whoop_days.skin_temp), sleep_s = COALESCE(EXCLUDED.sleep_s, whoop_days.sleep_s),
         in_bed_s = COALESCE(EXCLUDED.in_bed_s, whoop_days.in_bed_s), sleep_perf = COALESCE(EXCLUDED.sleep_perf, whoop_days.sleep_perf),
         sleep_eff = COALESCE(EXCLUDED.sleep_eff, whoop_days.sleep_eff), resp_rate = COALESCE(EXCLUDED.resp_rate, whoop_days.resp_rate),
         strain = COALESCE(EXCLUDED.strain, whoop_days.strain), kcal = COALESCE(EXCLUDED.kcal, whoop_days.kcal),
         light_s = COALESCE(EXCLUDED.light_s, whoop_days.light_s), deep_s = COALESCE(EXCLUDED.deep_s, whoop_days.deep_s), rem_s = COALESCE(EXCLUDED.rem_s, whoop_days.rem_s), awake_s = COALESCE(EXCLUDED.awake_s, whoop_days.awake_s), disturbances = COALESCE(EXCLUDED.disturbances, whoop_days.disturbances), sleep_need_s = COALESCE(EXCLUDED.sleep_need_s, whoop_days.sleep_need_s), sleep_consistency = COALESCE(EXCLUDED.sleep_consistency, whoop_days.sleep_consistency), bed_min = COALESCE(EXCLUDED.bed_min, whoop_days.bed_min), wake_min = COALESCE(EXCLUDED.wake_min, whoop_days.wake_min), updated_at = now()`,
      [d.day, d.recovery, d.hrv, d.rhr, d.spo2, d.skin_temp, d.sleep_s, d.in_bed_s, d.sleep_perf, d.sleep_eff, d.resp_rate, d.strain, d.kcal,
        d.light_s, d.deep_s, d.rem_s, d.awake_s, d.disturbances, d.sleep_need_s, d.sleep_consistency, d.bed_min, d.wake_min, me],
    );
  }
  await setSetting("whoop_last_sync", String(Date.now()));
  await setSetting("whoop_workouts_v", "2");
  await setSetting("whoop_days_v", "3");
  return days.length;
}

/** Take a named lock for up to `seconds` (a crashed holder's lock runs out). False if someone has it. */
async function claimLock(key: string, seconds: number): Promise<boolean> {
  const now = Date.now();
  const rows = await sql(
    `INSERT INTO settings (user_id, key, value) VALUES ($4, $1, $2) ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value
     WHERE settings.value::bigint < $3 RETURNING key`,
    [key, String(now), String(now - seconds * 1000), await uid()],
  );
  return rows.length > 0;
}

/** Sync if connected and the last sync was more than `minutes` ago. Never throws. */
export async function syncWhoopIfStale(minutes = 30) {
  try {
    if (!(await whoopConnected())) return;
    const last = Number((await getSetting("whoop_last_sync")) ?? 0);
    // Still owed the one-off re-fetch that fills in heart-rate zones: do it now whatever the time.
    const owed = (await getSetting("whoop_workouts_v")) !== "2" || (await getSetting("whoop_days_v")) !== "3";
    if (!owed && Date.now() - last < minutes * 60_000) return;
    // One sync at a time across every server: two phones opening the app together would otherwise
    // both fetch and both refresh the WHOOP token.
    if (!(await claimLock("whoop_sync_lock", 240))) return;
    try {
      await syncWhoop();
    } finally {
      await deleteSetting("whoop_sync_lock");
    }
  } catch (e) {
    console.error("[whoop sync]", e);
  }
}

/** Best effort: tell WHOOP to drop the app's access, then forget the tokens here. */
export async function disconnectWhoop() {
  try {
    const token = await getSetting("whoop_access_token");
    if (token) await fetch(`${WHOOP}/developer/v2/user/access`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  } catch {}
  await deleteSetting("whoop_access_token", "whoop_refresh_token", "whoop_expires_at", "whoop_last_sync");
}

export async function whoopDays(from: string, to = today()): Promise<WhoopDay[]> {
  const rows = await sql("SELECT * FROM whoop_days WHERE day >= $1 AND day <= $2 AND user_id = $3 ORDER BY day", [from, to, await uid()]);
  return rows.map((r) => ({
    day: r.day,
    recovery: r.recovery,
    hrv: r.hrv,
    rhr: r.rhr,
    spo2: r.spo2,
    skin_temp: r.skin_temp,
    sleep_s: r.sleep_s,
    in_bed_s: r.in_bed_s,
    sleep_perf: r.sleep_perf,
    sleep_eff: r.sleep_eff,
    resp_rate: r.resp_rate,
    strain: r.strain,
    kcal: r.kcal == null ? null : Number(r.kcal),
    light_s: r.light_s == null ? null : Number(r.light_s),
    deep_s: r.deep_s == null ? null : Number(r.deep_s),
    rem_s: r.rem_s == null ? null : Number(r.rem_s),
    awake_s: r.awake_s == null ? null : Number(r.awake_s),
    disturbances: r.disturbances == null ? null : Number(r.disturbances),
    sleep_need_s: r.sleep_need_s == null ? null : Number(r.sleep_need_s),
    sleep_consistency: r.sleep_consistency == null ? null : Number(r.sleep_consistency),
    bed_min: r.bed_min == null ? null : Number(r.bed_min),
    wake_min: r.wake_min == null ? null : Number(r.wake_min),
  }));
}

/** WHOOP's own colours: green 67–100, yellow 34–66, red 0–33. */
export function recoveryZone(r: number | null) {
  if (r == null) return "none" as const;
  return r >= 67 ? ("green" as const) : r >= 34 ? ("yellow" as const) : ("red" as const);
}

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** One line for Claude: average recovery, sleep and day strain over a set of days. */
export function whoopSummary(days: WhoopDay[]): string | null {
  if (!days.length) return null;
  const r = avg(days.map((d) => d.recovery));
  const s = avg(days.map((d) => d.sleep_s));
  const st = avg(days.map((d) => d.strain));
  const parts = [
    r != null && `recovery ${Math.round(r)}%`,
    s != null && `sleep ${(s / 3600).toFixed(1)} h`,
    st != null && `strain ${st.toFixed(1)}`,
  ].filter(Boolean);
  return parts.length ? `avg ${parts.join(", ")} (${days.length} days)` : null;
}
