/**
 * Weekly check-ins on Home: a mid-week check (Wednesday and Thursday) and a Sunday wrap-up
 * (Sunday, and again on Monday for the week just gone). The facts are worked out here; a short coach
 * note on top is written by Claude once per day (`/api/checkin`) and kept in settings.
 */
import { activitiesBetween, completion, plannedBetween, tonnage, withWods, type Activity, type Planned } from "./data";
import { addDays, label, today, weekStart } from "./dates";
import { getSetting, setSetting } from "./db";
import { liftHistory } from "./progress";
import { plannedKm } from "./running";
import { mainSets } from "./sets";
import { whoopDays, type WhoopDay } from "./whoop";

export type CheckinKind = "mid" | "wrap";

/** Which check-in Home shows today, if any, and for which week (its Monday). */
export function checkinFor(day = today()): { kind: CheckinKind; week: string } | null {
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  if (dow === 0) return { kind: "wrap", week: weekStart(day) };
  if (dow === 1) return { kind: "wrap", week: addDays(weekStart(day), -7) };
  if (dow === 3 || dow === 4) return { kind: "mid", week: weekStart(day) };
  return null;
}

type Session = { id: number; day: string; title: string; kind: Planned["kind"] };

export type CheckinFacts = {
  kind: CheckinKind;
  week: string;
  /** Last day counted: today for a week still going, Sunday for a finished one. */
  upTo: string;
  finished: boolean;
  planned: number;
  /** Done includes partly done sessions; `partly` says how many of them. */
  done: number;
  partly: number;
  missed: Session[];
  /** This week's sessions still to do (today's unfinished ones included). */
  toCome: Session[];
  runKm: number;
  runs: number;
  planKm: number;
  lastWeekKm: number;
  longestRun: { km: number; name: string; day: string } | null;
  lifts: number;
  sets: number;
  liftedKg: number;
  other: number;
  whoop: { recovery: number | null; sleepH: number | null; strain: number | null; kcal: number | null } | null;
  whoopLastWeek: { recovery: number | null; sleepH: number | null; strain: number | null; kcal: number | null } | null;
  bests: { lift: string; weight: number; reps: number; e1rm: number }[];
  nextWeek: Session[];
};

const avg = (xs: (number | null | undefined)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

function whoopAvg(days: WhoopDay[], from: string, to: string, skip?: string) {
  const d = days.filter((x) => x.day >= from && x.day <= to);
  if (!d.length) return null;
  const done = d.filter((x) => x.day !== skip); // today's strain/calories aren't finished
  return {
    recovery: avg(d.map((x) => x.recovery)),
    sleepH: avg(d.map((x) => (x.sleep_s != null ? x.sleep_s / 3600 : null))),
    strain: avg(done.map((x) => x.strain)),
    kcal: avg(done.map((x) => x.kcal)),
  };
}

const runKmOf = (acts: Activity[]) => acts.filter((a) => a.source === "strava" && a.kind === "run").reduce((t, a) => t + a.distance_m, 0) / 1000;

export async function checkinFacts(kind: CheckinKind, week: string, day = today()): Promise<CheckinFacts> {
  const end = addDays(week, 6);
  const finished = day > end;
  const upTo = finished ? end : day;
  const prev = addDays(week, -7);
  const [synced, planned, whoop, lifts] = await Promise.all([
    activitiesBetween(prev, addDays(end, 7)),
    plannedBetween(prev, addDays(end, 7)),
    whoopDays(prev, end).catch(() => [] as WhoopDay[]),
    liftHistory(),
  ]);
  const acts = withWods(synced, planned, day);
  const inWeek = acts.filter((a) => a.day >= week && a.day <= upTo);
  const weekPlan = planned.filter((p) => p.day >= week && p.day <= end);
  const status = (p: Planned) => completion(p, inWeek.filter((a) => a.day === p.day || a.plannedId === p.id)).status;
  const toSession = (p: Planned): Session => ({ id: p.id, day: p.day, title: p.title, kind: p.kind });

  const due = weekPlan.filter((p) => p.day <= upTo);
  // Partly done (e.g. 70% of the sets) counts as done, not missed. Only untouched sessions are missed.
  const missed = due.filter((p) => status(p) === "none" && (finished || p.day < day)).map(toSession);
  const toCome = finished ? [] : weekPlan.filter((p) => p.day >= day && (p.day > day ? status(p) !== "full" : status(p) === "none")).map(toSession);

  const runs = inWeek.filter((a) => a.source === "strava" && a.kind === "run");
  const longest = runs.reduce<Activity | null>((b, a) => (!b || a.distance_m > b.distance_m ? a : b), null);
  const logs = inWeek.filter((a) => a.source === "manual");

  // New bests: a compound lift's estimated max this week beating everything before the week.
  const bests = lifts.flatMap((l) => {
    const before = l.points.filter((p) => p.day < week);
    const thisWeek = l.points.filter((p) => p.day >= week && p.day <= upTo);
    if (!before.length || !thisWeek.length) return [];
    const top = thisWeek.reduce((a, b) => (b.e1rm > a.e1rm ? b : a));
    return top.e1rm > Math.max(...before.map((p) => p.e1rm)) ? [{ lift: l.name, weight: top.weight, reps: top.reps, e1rm: Math.round(top.e1rm) }] : [];
  });

  return {
    kind,
    week,
    upTo,
    finished,
    planned: weekPlan.length,
    done: due.filter((p) => status(p) !== "none").length,
    partly: due.filter((p) => status(p) === "partial").length,
    missed,
    toCome,
    runKm: runKmOf(inWeek),
    runs: runs.length,
    planKm: weekPlan.filter((p) => p.kind === "run").reduce((t, p) => t + (plannedKm(p.title, p.notes) ?? 0), 0),
    lastWeekKm: runKmOf(acts.filter((a) => a.day >= prev && a.day < week)),
    longestRun: longest ? { km: longest.distance_m / 1000, name: longest.name, day: longest.day } : null,
    lifts: logs.length,
    sets: logs.reduce((t, a) => t + (a.exercises ?? []).reduce((u, e) => u + mainSets(e.sets).length, 0), 0),
    liftedKg: Math.round(logs.reduce((t, a) => t + tonnage(a.exercises), 0)),
    other: inWeek.filter((a) => a.source !== "manual" && a.kind !== "run" && a.kind !== "strength").length,
    whoop: whoopAvg(whoop, week, upTo, finished ? undefined : day),
    whoopLastWeek: whoopAvg(whoop, prev, addDays(week, -1)),
    bests,
    nextWeek: kind === "wrap" ? planned.filter((p) => p.day > end && p.day <= addDays(end, 7)).map(toSession) : [],
  };
}

/** The facts as plain text for Claude. */
export function checkinDigest(f: CheckinFacts): string {
  const d = (day: string) => label(day, { weekday: "short", day: "numeric", month: "short" });
  const r1 = (n: number | null | undefined) => (n == null ? "n/a" : n.toFixed(1));
  const lines = [
    `${f.kind === "wrap" ? "Weekly wrap-up" : "Mid-week check"} for the week of ${d(f.week)} (counted up to ${d(f.upTo)}${f.finished ? ", week finished" : ", week still going"}).`,
    `Planned sessions: ${f.planned}; done so far: ${f.done}; missed: ${f.missed.length}; still to do: ${f.toCome.length}${f.partly ? ` (${f.partly} of them only partly, but counted as done)` : ""}.`,
    f.missed.length ? `Missed: ${f.missed.map((s) => `${d(s.day)} ${s.kind} "${s.title}"`).join("; ")}.` : "Missed: none.",
    f.toCome.length
      ? `Still to come this week (NOT missed, they will do these, including any on today ${d(f.upTo)}): ${f.toCome.map((s) => `${d(s.day)} ${s.kind} "${s.title}"`).join("; ")}.`
      : "",
    `Running: ${f.runKm.toFixed(1)} km in ${f.runs} runs${f.planKm ? ` (plan for the whole week ${f.planKm.toFixed(1)} km)` : ""}; last week ${f.lastWeekKm.toFixed(1)} km.${f.longestRun ? ` Longest: ${f.longestRun.km.toFixed(1)} km "${f.longestRun.name}" on ${d(f.longestRun.day)}.` : ""}`,
    `Lifting: ${f.lifts} sessions logged, ${f.sets} working sets, ${f.liftedKg.toLocaleString("en-GB")} kg lifted in total. Other workouts (WODs etc.): ${f.other}.`,
    f.bests.length ? `New bests: ${f.bests.map((b) => `${b.lift} ${b.weight}×${b.reps} (est. max ${b.e1rm} kg)`).join("; ")}.` : "",
    f.whoop
      ? `WHOOP averages this week: recovery ${r1(f.whoop.recovery)}%, sleep ${r1(f.whoop.sleepH)} h, day strain ${r1(f.whoop.strain)}, calories ${f.whoop.kcal != null ? Math.round(f.whoop.kcal) : "n/a"}. Last week: recovery ${r1(f.whoopLastWeek?.recovery)}%, sleep ${r1(f.whoopLastWeek?.sleepH)} h, strain ${r1(f.whoopLastWeek?.strain)}.`
      : "",
    f.nextWeek.length ? `Next week's plan: ${f.nextWeek.map((s) => `${d(s.day)} ${s.kind} "${s.title}"`).join("; ")}.` : "",
  ];
  return lines.filter(Boolean).join("\n");
}

// ---------- The coach's note, written once per check-in per day ----------

const noteKey = (kind: CheckinKind, week: string, day: string) => `checkin_note:v2:${kind}:${week}:${day}`;

export async function getCheckinNote(kind: CheckinKind, week: string, day = today()): Promise<string | null> {
  return getSetting(noteKey(kind, week, day));
}

export async function saveCheckinNote(kind: CheckinKind, week: string, text: string, day = today()) {
  await setSetting(noteKey(kind, week, day), text);
}
