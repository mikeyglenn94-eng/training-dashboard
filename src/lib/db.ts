import postgres from "postgres";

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
`;

const g = globalThis as unknown as { __q?: Promise<Query> };

async function connect(): Promise<Query> {
  const url = process.env.DATABASE_URL;
  let q: Query;
  if (url) {
    const pg = postgres(url, { ssl: "require", max: 1, prepare: false });
    q = async (t, p = []) => (await pg.unsafe(t, p as never[])) as unknown as Row[];
    for (const stmt of SCHEMA.split(";").map((s) => s.trim()).filter(Boolean)) await q(stmt);
  } else {
    // Local development only: an in-process Postgres stored in ./.localdb
    const { PGlite } = await import("@electric-sql/pglite");
    const db = new PGlite("./.localdb");
    await db.exec(SCHEMA);
    q = async (t, p = []) => (await db.query(t, p)).rows as Row[];
  }
  return q;
}

export async function sql(text: string, params: unknown[] = []): Promise<Row[]> {
  if (!g.__q) g.__q = connect().catch((e) => { g.__q = undefined; throw e; });
  const q = await g.__q;
  return q(text, params);
}

export async function getSetting(key: string): Promise<string | null> {
  const rows = await sql("SELECT value FROM settings WHERE key = $1", [key]);
  return rows[0]?.value ?? null;
}

export async function setSetting(key: string, value: string) {
  await sql(
    "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [key, value],
  );
}
