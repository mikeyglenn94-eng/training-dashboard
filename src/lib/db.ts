import { createHash } from "node:crypto";
import postgres from "postgres";
import { uid } from "./user";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
type Query = (text: string, params?: unknown[]) => Promise<Row[]>;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS activities (
  id BIGINT PRIMARY KEY,
  sport TEXT NOT NULL,
  name TEXT NOT NULL,
  day TEXT NOT NULL,
  start_epoch BIGINT NOT NULL,
  distance_m DOUBLE PRECISION NOT NULL DEFAULT 0,
  moving_s INTEGER NOT NULL DEFAULT 0,
  elevation_m DOUBLE PRECISION NOT NULL DEFAULT 0,
  avg_hr DOUBLE PRECISION
);
CREATE INDEX IF NOT EXISTS activities_day ON activities(day);
ALTER TABLE activities ADD COLUMN IF NOT EXISTS laps JSONB;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS calories DOUBLE PRECISION;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS stream JSONB;
CREATE TABLE IF NOT EXISTS strength_sessions (
  id SERIAL PRIMARY KEY,
  day TEXT NOT NULL,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  exercises JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS strength_day ON strength_sessions(day);
ALTER TABLE strength_sessions ADD COLUMN IF NOT EXISTS planned_id INTEGER;
ALTER TABLE strength_sessions ADD COLUMN IF NOT EXISTS skipped JSONB NOT NULL DEFAULT '[]';
ALTER TABLE strength_sessions ADD COLUMN IF NOT EXISTS ex_order JSONB NOT NULL DEFAULT '[]';
ALTER TABLE strength_sessions ADD COLUMN IF NOT EXISTS ex_groups JSONB;
CREATE TABLE IF NOT EXISTS planned (
  id SERIAL PRIMARY KEY,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS planned_day ON planned(day);
CREATE TABLE IF NOT EXISTS blocks (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  start_day TEXT NOT NULL,
  weeks INTEGER NOT NULL DEFAULT 6,
  lifts JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS boards (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  start_day TEXT NOT NULL,
  weeks INTEGER NOT NULL DEFAULT 6,
  lifts JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS body (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  at BIGINT NOT NULL,
  weight_kg DOUBLE PRECISION,
  fat_pct DOUBLE PRECISION,
  muscle_kg DOUBLE PRECISION,
  bone_kg DOUBLE PRECISION,
  water_pct DOUBLE PRECISION,
  bmi DOUBLE PRECISION
);
CREATE INDEX IF NOT EXISTS body_day ON body(day);
CREATE TABLE IF NOT EXISTS whoop_days (
  day TEXT PRIMARY KEY,
  recovery DOUBLE PRECISION,
  hrv DOUBLE PRECISION,
  rhr DOUBLE PRECISION,
  spo2 DOUBLE PRECISION,
  skin_temp DOUBLE PRECISION,
  sleep_s INTEGER,
  in_bed_s INTEGER,
  sleep_perf DOUBLE PRECISION,
  sleep_eff DOUBLE PRECISION,
  resp_rate DOUBLE PRECISION,
  strain DOUBLE PRECISION,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS whoop_workouts (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  start_epoch BIGINT NOT NULL,
  end_epoch BIGINT NOT NULL,
  sport TEXT NOT NULL DEFAULT '',
  strain DOUBLE PRECISION,
  avg_hr DOUBLE PRECISION
);
CREATE INDEX IF NOT EXISTS whoop_workouts_day ON whoop_workouts(day);
ALTER TABLE whoop_days ADD COLUMN IF NOT EXISTS kcal DOUBLE PRECISION;
ALTER TABLE whoop_days ADD COLUMN IF NOT EXISTS light_s INTEGER;
ALTER TABLE whoop_days ADD COLUMN IF NOT EXISTS deep_s INTEGER;
ALTER TABLE whoop_days ADD COLUMN IF NOT EXISTS rem_s INTEGER;
ALTER TABLE whoop_days ADD COLUMN IF NOT EXISTS awake_s INTEGER;
ALTER TABLE whoop_days ADD COLUMN IF NOT EXISTS disturbances INTEGER;
ALTER TABLE whoop_days ADD COLUMN IF NOT EXISTS sleep_need_s INTEGER;
ALTER TABLE whoop_days ADD COLUMN IF NOT EXISTS sleep_consistency DOUBLE PRECISION;
ALTER TABLE whoop_days ADD COLUMN IF NOT EXISTS bed_min INTEGER;
ALTER TABLE whoop_days ADD COLUMN IF NOT EXISTS wake_min INTEGER;
ALTER TABLE whoop_workouts ADD COLUMN IF NOT EXISTS max_hr DOUBLE PRECISION;
ALTER TABLE whoop_workouts ADD COLUMN IF NOT EXISTS kj DOUBLE PRECISION;
ALTER TABLE whoop_workouts ADD COLUMN IF NOT EXISTS zones JSONB;
CREATE TABLE IF NOT EXISTS coach_chats (
  id SERIAL PRIMARY KEY,
  messages JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  pw TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE settings ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE settings ALTER COLUMN user_id DROP DEFAULT;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE activities ALTER COLUMN user_id DROP DEFAULT;
ALTER TABLE strength_sessions ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE strength_sessions ALTER COLUMN user_id DROP DEFAULT;
ALTER TABLE planned ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE planned ALTER COLUMN user_id DROP DEFAULT;
ALTER TABLE planned ADD COLUMN IF NOT EXISTS place TEXT;
ALTER TABLE boards ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE boards ALTER COLUMN user_id DROP DEFAULT;
ALTER TABLE body ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE body ALTER COLUMN user_id DROP DEFAULT;
ALTER TABLE whoop_days ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE whoop_days ALTER COLUMN user_id DROP DEFAULT;
ALTER TABLE whoop_workouts ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE whoop_workouts ALTER COLUMN user_id DROP DEFAULT;
ALTER TABLE coach_chats ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE coach_chats ALTER COLUMN user_id DROP DEFAULT;
ALTER TABLE blocks ADD COLUMN IF NOT EXISTS user_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE blocks ALTER COLUMN user_id DROP DEFAULT;
ALTER TABLE settings DROP CONSTRAINT IF EXISTS settings_pkey;
CREATE UNIQUE INDEX IF NOT EXISTS settings_user_key ON settings(user_id, key);
ALTER TABLE whoop_days DROP CONSTRAINT IF EXISTS whoop_days_pkey;
CREATE UNIQUE INDEX IF NOT EXISTS whoop_days_user_day ON whoop_days(user_id, day);
CREATE INDEX IF NOT EXISTS activities_user_day ON activities(user_id, day);
CREATE INDEX IF NOT EXISTS strength_user_day ON strength_sessions(user_id, day);
CREATE INDEX IF NOT EXISTS planned_user_day ON planned(user_id, day);
CREATE INDEX IF NOT EXISTS whoop_workouts_user_day ON whoop_workouts(user_id, day);
CREATE INDEX IF NOT EXISTS body_user_day ON body(user_id, day);
CREATE TABLE IF NOT EXISTS session_templates (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'strength',
  weekday INTEGER NOT NULL DEFAULT 0,
  lift_id TEXT,
  main_name TEXT NOT NULL DEFAULT '',
  accessories TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS session_templates_user ON session_templates(user_id);
CREATE TABLE IF NOT EXISTS plan_drafts (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  template_id INTEGER
);
CREATE INDEX IF NOT EXISTS plan_drafts_user_day ON plan_drafts(user_id, day);
CREATE TABLE IF NOT EXISTS food (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  meal TEXT,
  name TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  whole_day BOOLEAN NOT NULL DEFAULT false,
  kcal DOUBLE PRECISION,
  protein_g DOUBLE PRECISION,
  carbs_g DOUBLE PRECISION,
  fat_g DOUBLE PRECISION,
  fibre_g DOUBLE PRECISION,
  sugar_g DOUBLE PRECISION
);
CREATE INDEX IF NOT EXISTS food_user_day ON food(user_id, day);
CREATE TABLE IF NOT EXISTS food_kinds (
  name TEXT PRIMARY KEY,
  level TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS session_scores (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  self_score INTEGER,
  ate_before BOOLEAN,
  note TEXT NOT NULL DEFAULT '',
  plan_score DOUBLE PRECISION,
  plan_reasons JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS session_scores_user_key ON session_scores(user_id, key);
CREATE INDEX IF NOT EXISTS session_scores_user_day ON session_scores(user_id, day);
CREATE TABLE IF NOT EXISTS day_plans (
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  plan JSONB NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS day_plans_user_day ON day_plans(user_id, day);
`;

const g = globalThis as unknown as { __q?: Promise<Query> };

async function connect(): Promise<Query> {
  const url = process.env.DATABASE_URL;
  let q: Query;
  if (url) {
    const pg = postgres(url, { ssl: "require", max: 1, prepare: false });
    q = async (t, p = []) => (await pg.unsafe(t, p as never[])) as unknown as Row[];
  } else {
    // Local development only: an in-process Postgres stored in ./.localdb
    const { PGlite } = await import("@electric-sql/pglite");
    const db = new PGlite("./.localdb");
    q = async (t, p = []) => (await db.query(t, p)).rows as Row[];
  }
  // The schema is run statement by statement (65 round trips), which made every cold start
  // slow. Run it only when SCHEMA has changed since it was last applied.
  const version = createHash("sha256").update(SCHEMA).digest("hex").slice(0, 16);
  const applied = await q("SELECT version FROM schema_version WHERE id = 1").catch(() => []);
  if (applied[0]?.version !== version) {
    for (const stmt of SCHEMA.split(";").map((s) => s.trim()).filter(Boolean)) await q(stmt);
    await bootstrapOwner(q);
    await q("CREATE TABLE IF NOT EXISTS schema_version (id INTEGER PRIMARY KEY, version TEXT NOT NULL)");
    await q(
      "INSERT INTO schema_version (id, version) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version",
      [version],
    );
  }
  return q;
}

/** Before accounts existed there was one password (APP_PASSWORD): it becomes the owner's (Mikey's) login. */
async function bootstrapOwner(q: Query) {
  const [{ n }] = await q("SELECT COUNT(*)::int AS n FROM users");
  if (n > 0) return;
  const { hashPassword } = await import("./password");
  const email = (process.env.OWNER_EMAIL || "mikeyglenn94@gmail.com").toLowerCase();
  const pw = await hashPassword(process.env.APP_PASSWORD || crypto.randomUUID());
  await q("INSERT INTO users (id, email, name, pw) VALUES (1, $1, 'Mikey', $2) ON CONFLICT DO NOTHING", [email, pw]);
  await q("SELECT setval(pg_get_serial_sequence('users', 'id'), (SELECT MAX(id) FROM users))");
}

export async function sql(text: string, params: unknown[] = []): Promise<Row[]> {
  if (!g.__q) g.__q = connect().catch((e) => { g.__q = undefined; throw e; });
  const q = await g.__q;
  return q(text, params);
}

/** The current user's setting. */
export async function getSetting(key: string): Promise<string | null> {
  return getSettingOf(await uid(), key);
}

export async function setSetting(key: string, value: string) {
  return setSettingOf(await uid(), key, value);
}

export async function deleteSetting(...keys: string[]) {
  if (keys.length) await sql("DELETE FROM settings WHERE user_id = $1 AND key = ANY($2)", [await uid(), keys]);
}

export async function getSettingOf(userId: number, key: string): Promise<string | null> {
  const rows = await sql("SELECT value FROM settings WHERE user_id = $1 AND key = $2", [userId, key]);
  return rows[0]?.value ?? null;
}

export async function setSettingOf(userId: number, key: string, value: string) {
  await sql(
    "INSERT INTO settings (user_id, key, value) VALUES ($1, $2, $3) ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value",
    [userId, key, value],
  );
}

/** Take a named lock for up to `seconds` (a crashed holder's lock runs out). False if someone has it. */
export async function claimLock(key: string, seconds: number): Promise<boolean> {
  const now = Date.now();
  const rows = await sql(
    `INSERT INTO settings (user_id, key, value) VALUES ($4, $1, $2) ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value
     WHERE settings.value::bigint < $3 RETURNING key`,
    [key, String(now), String(now - seconds * 1000), await uid()],
  );
  return rows.length > 0;
}
