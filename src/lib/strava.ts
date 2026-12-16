import { claimLock, deleteSetting, getSetting, setSetting, sql } from "./db";
import { isOwner, uid } from "./user";
import { addDays, today } from "./dates";

const API = "https://www.strava.com/api/v3";

/**
 * Each person uses their own Strava API app (Strava lets a new app connect only its owner), pasted
 * in Settings. The owner's can also come from STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET.
 */
export async function stravaKeys(): Promise<{ id: string; secret: string } | null> {
  const id = (await getSetting("strava_client_id")) || ((await isOwner()) ? process.env.STRAVA_CLIENT_ID : "");
  const secret = (await getSetting("strava_client_secret")) || ((await isOwner()) ? process.env.STRAVA_CLIENT_SECRET : "");
  return id && secret ? { id, secret } : null;
}

export async function stravaConfigured() {
  return Boolean(await stravaKeys());
}

export async function stravaConnected() {
  return Boolean(await getSetting("strava_refresh_token"));
}

type TokenResponse = { access_token: string; refresh_token: string; expires_at: number };

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const keys = await stravaKeys();
  if (!keys) throw new Error("Strava keys are not set");
  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: keys.id,
      client_secret: keys.secret,
      ...body,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Strava token error ${res.status}: ${await res.text()}`);
  return res.json();
}

async function saveTokens(t: TokenResponse) {
  await setSetting("strava_access_token", t.access_token);
  await setSetting("strava_refresh_token", t.refresh_token);
  await setSetting("strava_expires_at", String(t.expires_at));
}

export async function exchangeCode(code: string) {
  await saveTokens(await tokenRequest({ code, grant_type: "authorization_code" }));
}

async function accessToken(): Promise<string> {
  const expires = Number((await getSetting("strava_expires_at")) ?? 0);
  const current = await getSetting("strava_access_token");
  if (current && expires > Date.now() / 1000 + 120) return current;
  const refresh = await getSetting("strava_refresh_token");
  if (!refresh) throw new Error("Strava is not connected");
  const t = await tokenRequest({ refresh_token: refresh, grant_type: "refresh_token" });
  await saveTokens(t);
  return t.access_token;
}

type StravaActivity = {
  id: number;
  name: string;
  sport_type?: string;
  type: string;
  start_date: string;
  start_date_local: string;
  distance: number;
  moving_time: number;
  total_elevation_gain: number;
  average_heartrate?: number;
};

/** Pull new activities from Strava. Returns how many were saved. */
export async function syncStrava(): Promise<number> {
  const token = await accessToken();
  const me = await uid();
  const latest = await sql("SELECT MAX(start_epoch) AS e FROM activities WHERE user_id = $1", [me]);
  const fallback = Math.floor(new Date(addDays(today(), -180)).getTime() / 1000);
  // Re-check the last 2 days so edits and late uploads are picked up.
  const after = latest[0]?.e ? Number(latest[0].e) - 2 * 86400 : fallback;

  let saved = 0;
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(`${API}/athlete/activities?after=${after}&per_page=100&page=${page}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Strava error ${res.status}: ${await res.text()}`);
    const list = (await res.json()) as StravaActivity[];
    for (const a of list) {
      await sql(
        `INSERT INTO activities (id, sport, name, day, start_epoch, distance_m, moving_s, elevation_m, avg_hr, user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO UPDATE SET sport=EXCLUDED.sport, name=EXCLUDED.name, day=EXCLUDED.day,
           start_epoch=EXCLUDED.start_epoch, distance_m=EXCLUDED.distance_m, moving_s=EXCLUDED.moving_s,
           elevation_m=EXCLUDED.elevation_m, avg_hr=EXCLUDED.avg_hr,
           stream = CASE WHEN activities.distance_m = EXCLUDED.distance_m THEN activities.stream END
         WHERE activities.user_id = EXCLUDED.user_id`,
        [
          a.id,
          a.sport_type || a.type,
          a.name,
          a.start_date_local.slice(0, 10),
          Math.floor(new Date(a.start_date).getTime() / 1000),
          a.distance || 0,
          Math.round(a.moving_time || 0),
          a.total_elevation_gain || 0,
          a.average_heartrate ?? null,
          me,
        ],
      );
      saved++;
    }
    if (list.length < 100) break;
  }
  await setSetting("strava_last_sync", String(Date.now()));
  return saved;
}

/** Sync if the last sync was more than `minutes` ago. Never throws. */
export async function syncIfStale(minutes = 15) {
  try {
    if (!(await stravaConnected())) return;
    const last = Number((await getSetting("strava_last_sync")) ?? 0);
    if (Date.now() - last < minutes * 60_000) return;
    // One sync at a time: a page that refreshes itself while a sync is still running
    // (see SyncRefresh) mustn't start a second one.
    if (!(await claimLock("strava_sync_lock", 120))) return;
    try {
      await syncStrava();
    } finally {
      await deleteSetting("strava_sync_lock");
    }
  } catch (e) {
    console.error("Strava sync failed", e);
  }
}

export type Lap = { distance_m: number; moving_s: number };

/** Laps for one activity, fetched from Strava once and then kept. */
export async function activityLaps(id: string | number): Promise<Lap[]> {
  const [row] = await sql("SELECT laps FROM activities WHERE id = $1 AND user_id = $2", [id, await uid()]);
  if (!row) return [];
  if (row.laps) return typeof row.laps === "string" ? JSON.parse(row.laps) : row.laps;
  if (!(await stravaConnected())) return [];
  try {
    const token = await accessToken();
    const res = await fetch(`${API}/activities/${id}/laps`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!res.ok) throw new Error(`Strava laps error ${res.status}`);
    const raw = (await res.json()) as { distance: number; moving_time: number }[];
    const laps: Lap[] = raw.map((l) => ({ distance_m: l.distance || 0, moving_s: Math.round(l.moving_time || 0) }));
    await sql("UPDATE activities SET laps = $1 WHERE id = $2 AND user_id = $3", [laps, id, await uid()]);
    return laps;
  } catch (e) {
    console.error(e);
    return [];
  }
}

/**
 * Calories the watch (Garmin) recorded for an activity. Only Strava's detailed activity has them, so
 * they're fetched once when first needed and kept. Null when there are none.
 */
export async function activityCalories(id: string | number): Promise<number | null> {
  const [row] = await sql("SELECT calories FROM activities WHERE id = $1 AND user_id = $2", [id, await uid()]);
  if (!row) return null;
  if (row.calories != null) return Number(row.calories) > 0 ? Number(row.calories) : null;
  if (!(await stravaConnected())) return null;
  try {
    const token = await accessToken();
    const res = await fetch(`${API}/activities/${id}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!res.ok) throw new Error(`Strava activity error ${res.status}`);
    const a = (await res.json()) as { calories?: number };
    const kcal = typeof a.calories === "number" && a.calories > 0 ? Math.round(a.calories) : 0;
    await sql("UPDATE activities SET calories = $1 WHERE id = $2 AND user_id = $3", [kcal, id, await uid()]);
    return kcal || null;
  } catch (e) {
    console.error(e);
    return null;
  }
}

/**
 * The run second by second (time, distance, heart rate) for the plan breakdown on the run page.
 * Fetched from Strava once and kept. Null when Strava has none.
 */
export async function activityStream(id: string | number): Promise<{ t: number[]; d: number[]; hr: (number | null)[] } | null> {
  const me = await uid();
  const [row] = await sql("SELECT stream FROM activities WHERE id = $1 AND user_id = $2", [id, me]);
  if (!row) return null;
  if (row.stream) {
    const s = typeof row.stream === "string" ? JSON.parse(row.stream) : row.stream;
    return s?.t?.length ? s : null;
  }
  if (!(await stravaConnected())) return null;
  try {
    const token = await accessToken();
    const res = await fetch(`${API}/activities/${id}/streams?keys=time,distance,heartrate&key_by_type=true`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Strava streams error ${res.status}`);
    const j = (await res.json()) as Record<string, { data?: number[] }>;
    const t = j.time?.data ?? [];
    const d = j.distance?.data ?? [];
    const hr = j.heartrate?.data ?? [];
    const stream = t.length && d.length === t.length ? { t, d: d.map((x) => Math.round(x * 10) / 10), hr: hr.length === t.length ? hr : t.map(() => null) } : { t: [], d: [], hr: [] };
    await sql("UPDATE activities SET stream = $1 WHERE id = $2 AND user_id = $3", [stream, id, me]);
    return stream.t.length ? stream : null;
  } catch (e) {
    console.error("[strava stream]", e);
    return null;
  }
}
