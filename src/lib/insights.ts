/**
 * Progress page brains: race time estimates from recent Strava runs, the person's goals, and the
 * facts of the last 4 weeks that Claude turns into a written review (see /api/insights).
 */
import { mainSets, setText } from "./sets";
import { activitiesBetween, completion, plannedBetween, withWods, type Activity } from "@/lib/data";
import { addDays, label, today, weekStart } from "@/lib/dates";
import { getSetting, setSetting } from "@/lib/db";
import { liftHistory } from "@/lib/progress";
import { bodySeries, bodySummary } from "@/lib/body";
import { whoopDays, whoopSummary } from "@/lib/whoop";

// ---------- Race estimates ----------

export const RACES = [
  { name: "5K", meters: 5000 },
  { name: "10K", meters: 10000 },
  { name: "Half", meters: 21097.5 },
] as const;

export type RaceEstimate = {
  name: string;
  seconds: number;
  from: { name: string; day: string; km: number; pace: string };
};

const isRealRun = (a: Activity) => a.source === "strava" && a.kind === "run" && /Run/.test(a.sport);

export function clock(s: number) {
  s = Math.round(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
export const pace = (s: number, m: number) => `${clock(s / (m / 1000))}/km`;

/**
 * Riegel's formula (T2 = T1 × (D2/D1)^1.06) from each run of 3 km+ in the last 8 weeks; the fastest
 * prediction wins. Built from training runs, not races, so it tends to be on the slow side.
 */
export function raceEstimates(acts: Activity[], from: string): RaceEstimate[] {
  const runs = acts.filter((a) => isRealRun(a) && a.day >= from && a.distance_m >= 3000 && a.moving_s > 0);
  if (!runs.length) return [];
  return RACES.map((r) => {
    let best: RaceEstimate | null = null;
    for (const a of runs) {
      const t = a.moving_s * (r.meters / a.distance_m) ** 1.06;
      if (!best || t < best.seconds)
        best = { name: r.name, seconds: t, from: { name: a.name, day: a.day, km: Math.round(a.distance_m / 100) / 10, pace: pace(a.moving_s, a.distance_m) } };
    }
    return best!;
  });
}

// ---------- Goals ----------

export async function getGoals(): Promise<string[]> {
  try {
    const v = JSON.parse((await getSetting("goals")) ?? "[]");
    return Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, 2) : [];
  } catch {
    return [];
  }
}

export async function saveGoals(goals: string[]) {
  await setSetting("goals", JSON.stringify(goals.map((g) => g.trim().slice(0, 120)).filter(Boolean).slice(0, 2)));
}

// ---------- Saved review ----------

export type Review = { text: string; at: string; goals: string[] };

export async function getReview(): Promise<Review | null> {
  try {
    return JSON.parse((await getSetting("review")) ?? "null");
  } catch {
    return null;
  }
}

export async function saveReview(r: Review) {
  await setSetting("review", JSON.stringify(r));
}

// ---------- The facts for Claude ----------

const MIN_PER_SET = 2.5; // rough time per working set incl. rest, for logged lifting with no watch time

/** Plain-text summary of the last 4 full weeks plus this week so far. */
export async function trainingDigest(): Promise<string> {
  const day = today();
  const thisMonday = weekStart(day);
  const from = addDays(thisMonday, -28);
  const [synced, planned, lifts, goals, body, whoop] = await Promise.all([
    activitiesBetween(addDays(from, -28), day),
    plannedBetween(from, addDays(thisMonday, 6)),
    liftHistory(),
    getGoals(),
    bodySeries().catch(() => []),
    whoopDays(from, day).catch(() => []),
  ]);
  const acts = withWods(synced, planned, day);
  const est = raceEstimates(acts, addDays(day, -56));
  const out: string[] = [];

  out.push(`Today: ${label(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.`);
  out.push(goals.length ? `Goals: ${goals.map((g, i) => `(${i + 1}) ${g}`).join("; ")}.` : "No goals set.");
  const bodyLine = bodySummary(body);
  if (bodyLine) out.push(bodyLine);
  if (est.length)
    out.push(
      `Race estimates (Riegel from best training run in last 8 weeks, likely conservative): ${est.map((e) => `${e.name} ${clock(e.seconds)}`).join(", ")}; based on "${est[0].from.name}" ${est[0].from.km} km at ${est[0].from.pace} on ${est[0].from.day}.`,
    );

  for (let w = 0; w < 5; w++) {
    const start = addDays(from, w * 7);
    const end = addDays(start, 6);
    const inWeek = acts.filter((a) => a.day >= start && a.day <= end && a.day <= day);
    const plan = planned.filter((p) => p.day >= start && p.day <= end && p.day <= day);
    const runs = inWeek.filter(isRealRun);
    const cardio = inWeek.filter((a) => a.source !== "manual" && a.kind !== "strength");
    const logs = inWeek.filter((a) => a.source === "manual");
    const watchLift = inWeek.filter((a) => a.source === "strava" && a.kind === "strength");
    const sets = logs.reduce((t, a) => t + (a.exercises ?? []).reduce((u, e) => u + mainSets(e.sets).length, 0), 0);
    const liftMin = watchLift.length ? watchLift.reduce((t, a) => t + a.moving_s / 60, 0) : sets * MIN_PER_SET;
    const runKm = runs.reduce((t, a) => t + a.distance_m, 0) / 1000;
    const cardioMin = cardio.reduce((t, a) => t + a.moving_s / 60, 0);
    const longest = runs.reduce((m, a) => Math.max(m, a.distance_m), 0) / 1000;
    const done = plan.map((p) => completion(p, inWeek));

    out.push(
      `\n## Week of ${label(start, { day: "numeric", month: "short" })}${end >= day ? " (this week, so far)" : ""}`,
      `Running: ${runKm.toFixed(1)} km in ${runs.length} runs (longest ${longest.toFixed(1)} km). Other cardio: ${Math.round(cardioMin - runs.reduce((t, a) => t + a.moving_s / 60, 0))} min. Lifting: ${logs.length + (logs.length ? 0 : watchLift.length)} sessions, ${sets} logged sets, about ${Math.round(liftMin)} min${watchLift.length ? " (watch time)" : ` (estimated at ${MIN_PER_SET} min per set)`}.`,
      `Time split: cardio ${Math.round(cardioMin)} min vs lifting ~${Math.round(liftMin)} min.`,
      `Plan: ${done.filter((c) => c.status === "full").length} of ${plan.length} sessions fully done${done.some((c) => c.status === "partial") ? `, ${done.filter((c) => c.status === "partial").length} partly` : ""}.`,
    );
    const wh = whoopSummary(whoop.filter((d) => d.day >= start && d.day <= end));
    if (wh) out.push(`WHOOP: ${wh}.`);
    for (const a of [...inWeek].sort((x, y) => (x.day < y.day ? -1 : 1))) {
      const d = label(a.day, { weekday: "short", day: "numeric" });
      if (a.source === "manual")
        out.push(`- ${d} lifting "${a.name}": ${(a.exercises ?? []).map((e) => `${e.name} ${setText(e.sets, ",")}${e.note ? ` (note: ${e.note})` : ""}`).join("; ")}${a.strain != null ? ` [WHOOP strain ${a.strain.toFixed(1)}]` : ""}`);
      else if (a.source === "plan") out.push(`- ${d} WOD "${a.name}" (counted as 15 min)`);
      else
        out.push(
          `- ${d} ${a.sport} "${a.name}": ${a.distance_m ? `${(a.distance_m / 1000).toFixed(1)} km, ` : ""}${Math.round(a.moving_s / 60)} min${isRealRun(a) && a.distance_m > 500 ? `, ${pace(a.moving_s, a.distance_m)}` : ""}${a.avg_hr ? `, avg HR ${Math.round(a.avg_hr)}` : ""}${a.strain != null ? `, WHOOP strain ${a.strain.toFixed(1)}` : ""}`,
        );
    }
    const missed = plan.filter((p, i) => done[i].status !== "full" && p.day < day);
    if (missed.length) out.push(`Not (fully) done: ${missed.map((p) => `${label(p.day, { weekday: "short" })} ${p.kind} "${p.title}"`).join(", ")}.`);
  }

  const recentLifts = lifts.filter((l) => l.last.day >= from);
  if (recentLifts.length)
    out.push(
      `\n## Compound lifts (est. 1RM)`,
      ...recentLifts.map((l) => {
        const before = l.points.filter((p) => p.day < from).at(-1);
        return `- ${l.name}: now ~${Math.round(l.last.e1rm)} kg (${l.last.weight}×${l.last.reps} on ${l.last.day}), best ${Math.round(l.best.e1rm)} kg${before ? `, 4+ weeks ago ~${Math.round(before.e1rm)} kg` : ""}`;
      }),
    );
  const upcoming = planned.filter((p) => p.day > day);
  if (upcoming.length) out.push(`\n## Still planned this week\n${upcoming.map((p) => `- ${p.day} ${p.kind} "${p.title}"`).join("\n")}`);
  return out.join("\n");
}
