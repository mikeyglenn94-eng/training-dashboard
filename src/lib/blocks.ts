import { getSetting, sql, type Row } from "./db";
import { addDays, today } from "./dates";
import type { Exercise } from "./data";
import {
  DEFAULT_SETTINGS,
  checkSession,
  epley,
  nameKey,
  plannedWeek,
  recommend,
  liftStatus,
  weekOf,
  weeklyE1RM,
  type Block,
  type BlockLift,
  type BlockSettings,
  type LoggedSession,
  type Rec,
  type SessionCheck,
  type Status,
} from "./block";

const parse = <T,>(v: unknown, fallback: T): T => {
  if (v == null) return fallback;
  if (typeof v === "string") {
    try { return JSON.parse(v) as T; } catch { return fallback; }
  }
  return v as T;
};

function toBlock(r: Row): Block {
  // Older rows or hand-edited data: fill in anything missing.
  const lifts = parse<BlockLift[]>(r.lifts, []).map((l) => ({
    ...l,
    overrides: l.overrides ?? {},
    knots: l.knots ?? [],
    dismissed: l.dismissed ?? [],
    phases: l.phases ?? [],
  }));
  return { id: r.id, name: r.name, startDay: r.start_day, weeks: Number(r.weeks), lifts };
}

export async function getBlock(id: number): Promise<Block | null> {
  const [r] = await sql("SELECT * FROM blocks WHERE id = $1", [id]);
  return r ? toBlock(r) : null;
}

export async function listBlocks(): Promise<Block[]> {
  return (await sql("SELECT * FROM blocks ORDER BY start_day DESC, id DESC")).map(toBlock);
}

/** The block running today, else the next one to start, else the latest. */
export async function currentBlock(): Promise<Block | null> {
  const all = await listBlocks();
  const t = today();
  return (
    all.find((b) => b.startDay <= t && t < addDays(b.startDay, b.weeks * 7)) ??
    [...all].reverse().find((b) => b.startDay > t) ??
    all[0] ??
    null
  );
}

export async function blockSettings(): Promise<BlockSettings> {
  const raw = await getSetting("block_settings");
  const s = parse<Partial<BlockSettings>>(raw, {});
  return {
    bar: Number(s.bar) > 0 ? Number(s.bar) : DEFAULT_SETTINGS.bar,
    plates: Array.isArray(s.plates) && s.plates.length ? s.plates.map(Number).filter((x) => x > 0) : DEFAULT_SETTINGS.plates,
    repPct: s.repPct && Object.keys(s.repPct).length ? s.repPct : DEFAULT_SETTINGS.repPct,
  };
}

/** Every logged session in the block's dates that contains each lift, keyed by lift id. */
export async function blockSessions(b: Block): Promise<Record<string, LoggedSession[]>> {
  const end = addDays(b.startDay, b.weeks * 7 - 1);
  const rows = await sql(
    "SELECT day, planned_id, exercises FROM strength_sessions WHERE day >= $1 AND day <= $2 ORDER BY day, id",
    [b.startDay, end],
  );
  const out: Record<string, LoggedSession[]> = {};
  for (const l of b.lifts) out[l.id] = [];
  for (const r of rows) {
    const ex = parse<Exercise[]>(r.exercises, []);
    for (const l of b.lifts) {
      const e = ex.find((x) => nameKey(x.name) === nameKey(l.name));
      if (!e) continue;
      const sets = e.sets.filter((s) => s.weight != null || s.reps != null);
      if (sets.length) out[l.id].push({ day: r.day, week: weekOf(b.startDay, r.day), plannedId: r.planned_id ?? null, sets });
    }
  }
  return out;
}

/** Best e1RM ever logged for each name, and the best set from the most recent session. */
export async function liftBests(): Promise<Record<string, { allTime: number; recent: number; recentDay: string; recentSets: string }>> {
  const rows = await sql("SELECT day, exercises FROM strength_sessions ORDER BY day, id");
  const out: Record<string, { allTime: number; recent: number; recentDay: string; recentSets: string }> = {};
  for (const r of rows) {
    for (const e of parse<Exercise[]>(r.exercises, [])) {
      const k = nameKey(e.name);
      const vals = e.sets.filter((s) => s.weight && s.reps && s.reps <= 12).map((s) => epley(s.weight!, s.reps!));
      if (!k || !vals.length) continue;
      const best = Math.max(...vals);
      const prev = out[k];
      out[k] = {
        allTime: Math.max(prev?.allTime ?? 0, best),
        recent: best,
        recentDay: r.day,
        recentSets: e.sets.map((s) => `${s.weight ?? "BW"}×${s.reps ?? "?"}`).join(", "),
      };
    }
  }
  return out;
}

export function currentWeek(b: Block): number {
  return Math.min(b.weeks, weekOf(b.startDay, today()));
}

export type LiftState = {
  lift: BlockLift;
  sessions: LoggedSession[];
  checks: SessionCheck[];
  status: Status;
  rec: Rec | null;
  weekly: (number | null)[];
  current: number | null;
  changePct: number | null;
};

export function liftState(b: Block, l: BlockLift, sessions: LoggedSession[], s: BlockSettings): LiftState {
  const cw = currentWeek(b);
  const inBlock = sessions.filter((x) => x.week >= 1 && x.week <= b.weeks);
  const checks = inBlock.map((x) => checkSession(plannedWeek(l, x.week, s), x));
  const weekly = weeklyE1RM(inBlock, b.weeks);
  const logged = weekly.filter((x): x is number => x != null);
  const current = logged.length ? logged[logged.length - 1] : l.startE1RM;
  const base = weekly[0] ?? l.startE1RM;
  return {
    lift: l,
    sessions: inBlock,
    checks,
    status: liftStatus(checks),
    rec: recommend(l, checks, cw, b.weeks),
    weekly,
    current,
    changePct: current != null && base ? ((current - base) / base) * 100 : null,
  };
}

/** Planned sets for every block lift on a day, keyed by name, for hints in the logger. */
export async function blockHintsFor(day: string): Promise<Record<string, { weight: number; reps: number }[]>> {
  const all = await listBlocks();
  const b = all.find((x) => x.startDay <= day && day < addDays(x.startDay, x.weeks * 7));
  if (!b) return {};
  const s = await blockSettings();
  const w = weekOf(b.startDay, day);
  const out: Record<string, { weight: number; reps: number }[]> = {};
  for (const l of b.lifts) {
    const sets = plannedWeek(l, w, s);
    if (sets.length) out[nameKey(l.name)] = sets.map((x) => ({ weight: x.weight, reps: x.reps }));
  }
  return out;
}
