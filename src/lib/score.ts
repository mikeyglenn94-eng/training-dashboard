/**
 * Session scores (Dec 2026): Mikey's own 1–5 for each session, whether he ate before it, and the
 * plan score the app works out (see `score-core.ts`). Stored in `session_scores`, one row per
 * session key: `p<planned id>` for a planned session, else the activity id (`s<strava id>` for an
 * unplanned run, `m<log id>` for unplanned lifting). WODs and rides aren't scored (Mikey's choice).
 * Later these get set against food, sleep and recovery.
 */
import { getSetting, setSetting, sql } from "@/lib/db";
import { activitiesBetween, completion, plannedBetween, type Activity, type Exercise, type Planned } from "@/lib/data";
import { addDays, label, today } from "@/lib/dates";
import { plannedKm, targetPaces } from "@/lib/running";
import { isStructured, parsePlanParts, splitRun } from "@/lib/workout";
import { activityStream } from "@/lib/strava";
import { parsePlan } from "@/lib/plan";
import { mainSets } from "@/lib/sets";
import { listBoards, weekOf, endDay } from "@/lib/board";
import { counts, cellSets } from "@/lib/board-core";
import { liftPlanScore, runPlanScore, type LiftCheck, type PaceCheck, type PlanScore } from "@/lib/score-core";
import { uid } from "@/lib/user";

export type Score = {
  key: string;
  self: number | null;
  ateBefore: boolean | null;
  note: string;
  plan: number | null;
  reasons: string[];
};

const SCORED = ["run", "strength"];

export async function scoresFor(keys: string[]): Promise<Record<string, Score>> {
  if (!keys.length) return {};
  const rows = await sql("SELECT * FROM session_scores WHERE user_id = $1 AND key = ANY($2)", [await uid(), keys]);
  return Object.fromEntries(rows.map((r) => [r.key, toScore(r)]));
}

function toScore(r: Record<string, unknown>): Score {
  const reasons = typeof r.plan_reasons === "string" ? JSON.parse(r.plan_reasons) : r.plan_reasons;
  return {
    key: String(r.key),
    self: r.self_score == null ? null : Number(r.self_score),
    ateBefore: r.ate_before == null ? null : Boolean(r.ate_before),
    note: String(r.note ?? ""),
    plan: r.plan_score == null ? null : Number(r.plan_score),
    reasons: Array.isArray(reasons) ? reasons : [],
  };
}

/** Save his own score / ate-before / note (only the fields given). */
export async function saveSelf(key: string, day: string, kind: string, f: { self?: number | null; ateBefore?: boolean | null; note?: string }) {
  if (!/^(p|s|m)\d+$/.test(key)) throw new Error("bad key");
  if (f.self != null && !(Number.isInteger(f.self) && f.self >= 1 && f.self <= 5)) throw new Error("bad score");
  await sql(
    `INSERT INTO session_scores (user_id, key, day, kind, self_score, ate_before, note, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7, now())
     ON CONFLICT (user_id, key) DO UPDATE SET
       self_score = CASE WHEN $8 THEN EXCLUDED.self_score ELSE session_scores.self_score END,
       ate_before = CASE WHEN $9 THEN EXCLUDED.ate_before ELSE session_scores.ate_before END,
       note = CASE WHEN $10 THEN EXCLUDED.note ELSE session_scores.note END,
       updated_at = now()`,
    [await uid(), key, day, kind, f.self ?? null, f.ateBefore ?? null, (f.note ?? "").slice(0, 500), "self" in f, "ateBefore" in f, "note" in f],
  );
}

async function savePlan(key: string, day: string, kind: string, s: PlanScore | null) {
  await sql(
    `INSERT INTO session_scores (user_id, key, day, kind, plan_score, plan_reasons, updated_at) VALUES ($1,$2,$3,$4,$5,$6, now())
     ON CONFLICT (user_id, key) DO UPDATE SET plan_score = EXCLUDED.plan_score, plan_reasons = EXCLUDED.plan_reasons, updated_at = now()`,
    [await uid(), key, day, kind, s?.score ?? null, s?.reasons ?? []],
  );
}

/** The plan score of a planned run or lifting session (null if nothing to judge it on yet). */
export async function planScore(p: Planned, acts: Activity[]): Promise<PlanScore | null> {
  if (p.kind === "run") {
    const runs = acts.filter((a) => a.source === "strava" && a.day === p.day && a.kind === "run");
    if (!runs.length) return null;
    const done = runs.reduce((t, a) => t + a.distance_m, 0);
    const main = [...runs].sort((a, b) => b.distance_m - a.distance_m)[0];
    const parts = parsePlanParts(p.notes);
    const paces: PaceCheck[] = [];
    if (isStructured(parts) && main.distance_m >= 1500) {
      const stream = await activityStream(main.id.slice(1));
      if (stream) {
        for (const x of splitRun(parts, stream)) {
          if (x.target && x.pace != null && x.distance_m > 0) paces.push({ label: x.label, meters: x.distance_m, pace: x.pace, lo: x.target.lo, hi: x.target.hi });
        }
      }
    } else {
      // One steady run: the whole run's pace against the pace (or range) written in the plan.
      const t = targetPaces(`${p.title}\n${p.notes}`);
      if (t.length >= 1 && t.length <= 2 && main.distance_m > 0 && main.moving_s > 0) {
        paces.push({ label: "Pace", meters: main.distance_m, pace: main.moving_s / (main.distance_m / 1000), lo: t[0], hi: t[t.length - 1] });
      }
    }
    return runPlanScore({ plannedKm: plannedKm(p.title, p.notes), doneMeters: done, paces });
  }
  if (p.kind === "strength") {
    const log = acts.find((a) => a.source === "manual" && a.plannedId === p.id);
    const ex: Exercise[] = log?.exercises ?? [];
    const doneSets = ex.reduce((t, e) => t + mainSets(e.sets).length, 0);
    if (!doneSets) return null;
    const plannedSets = parsePlan(p.notes).reduce((t, e) => t + e.sets, 0);
    const lifts: LiftCheck[] = [];
    const board = (await listBoards()).find((b) => b.startDay <= p.day && p.day <= endDay(b));
    if (board) {
      const w = weekOf(board, p.day);
      for (const l of board.lifts) {
        const cell = l.cells[w - 1];
        const e = cell && ex.find((x) => counts(l, x.name));
        if (!cell || !e) continue;
        const targets = cellSets(cell);
        if (targets.length) lifts.push({ name: l.name, targets, done: mainSets(e.sets).map((s) => ({ weight: s.weight, reps: s.reps })) });
      }
    }
    return liftPlanScore({ plannedSets, doneSets, lifts });
  }
  return null;
}

/** Work out and save plan scores for sessions in the last few days (they can change as data lands). */
export async function refreshPlanScores(days = 3) {
  const to = today();
  const from = addDays(to, -days);
  const [acts, planned] = await Promise.all([activitiesBetween(from, to), plannedBetween(from, to)]);
  for (const p of planned) {
    if (!SCORED.includes(p.kind) || completion(p, acts).status === "none") continue;
    await savePlan(`p${p.id}`, p.day, p.kind, await planScore(p, acts));
  }
}

/** Score and save one planned session now (run/session pages), returning it. */
export async function planScoreNow(p: Planned): Promise<PlanScore | null> {
  const acts = await activitiesBetween(p.day, p.day);
  const s = await planScore(p, acts);
  if (s || completion(p, acts).status !== "none") await savePlan(`p${p.id}`, p.day, p.kind, s);
  return s;
}

export type ToScore = { key: string; day: string; dayLabel: string; kind: string; title: string; href: string | null };

/** Sessions put away with Done on Home (setting `score_dismissed`, newest last). */
async function dismissed(): Promise<string[]> {
  const raw = await getSetting("score_dismissed");
  return raw ? (JSON.parse(raw) as string[]) : [];
}

export async function dismissScores(keys: string[]) {
  const all = [...new Set([...(await dismissed()), ...keys])].slice(-100);
  await setSetting("score_dismissed", JSON.stringify(all));
}

/** Runs and lifting done in the last `days` days that he hasn't scored himself or put away with Done, newest first. */
export async function unscored(days = 3): Promise<ToScore[]> {
  const to = today();
  const from = addDays(to, -days);
  const [acts, planned] = await Promise.all([activitiesBetween(from, to), plannedBetween(from, to)]);
  const items: ToScore[] = [];
  const covered = new Set<string>();
  for (const p of planned) {
    if (!SCORED.includes(p.kind) || completion(p, acts).status === "none") continue;
    items.push({ key: `p${p.id}`, day: p.day, dayLabel: "", kind: p.kind, title: p.title, href: p.kind === "strength" ? `/session/${p.id}` : `/run/${p.id}` });
    covered.add(`${p.day}:${p.kind}`);
  }
  for (const a of acts) {
    if (a.kind === "run" && a.source === "strava" && !covered.has(`${a.day}:run`) && a.distance_m >= 1000) {
      items.push({ key: a.id, day: a.day, dayLabel: "", kind: "run", title: a.name, href: null });
    }
    if (a.source === "manual" && !a.plannedId) items.push({ key: a.id, day: a.day, dayLabel: "", kind: "strength", title: a.name, href: `/lifts/${a.id.slice(1)}` });
  }
  const [done, away] = await Promise.all([scoresFor(items.map((i) => i.key)), dismissed()]);
  const t = today();
  return items
    .filter((i) => done[i.key]?.self == null && !away.includes(i.key))
    .map((i) => ({ ...i, dayLabel: i.day === t ? "Today" : i.day === addDays(t, -1) ? "Yesterday" : label(i.day, { weekday: "long" }) }))
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}
