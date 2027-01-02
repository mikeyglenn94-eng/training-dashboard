/**
 * Week planner: pure helpers (no database), shared by the planner page, the server and the tests.
 *
 * Mikey's long-term plan lives on the Block tab (one row per main lift, one cell per week). His
 * lifting week is the same few sessions every week (Lower Push, Upper, Arms, Weightlifting, Lower
 * Pull), each with one main lift from the Block tab plus accessories that don't change. A saved
 * session ("template") remembers that, so next week's lifting can be drafted from the Block tab.
 */
import { cellLabel, counts, type BoardLift, type Cell } from "./board-core.ts";
import { isStructured, parsePlanParts } from "./workout.ts";
import { plannedKm } from "./running.ts";

export type Template = {
  id: number;
  title: string;
  kind: string;
  /** 0 = Monday … 6 = Sunday */
  weekday: number;
  /** The Block tab row whose week's numbers go on the main line, or null for none. */
  liftId: string | null;
  /** How the main lift is written in the session ("Back squat"). */
  mainName: string;
  /** The other lines, one per exercise, the same every week. */
  accessories: string;
  position: number;
};

export type PlanItem = { id: number; day: string; kind: string; title: string; notes: string; draft: boolean };

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** "2x10" → "2 x 10", "5 x 3-5" stays, "10/8/6/4" stays. */
function schemeText(s: string) {
  return s.trim().replace(/^(\d{1,2})\s*[x×]\s*/i, "$1 x ");
}

/** The main lift's line for one week: "Back squat 2 x 10 @ 80 kg", or just the name if that week is empty. */
export function mainLine(mainName: string, cell: Cell | undefined): string {
  const name = mainName.trim();
  if (!cell || (!cell.scheme.trim() && !cell.target.trim())) return name;
  return [name, cellLabel({ scheme: schemeText(cell.scheme), target: cell.target })].filter(Boolean).join(" ");
}

/** A saved session written out for one week of the block. */
export function draftNotes(t: Pick<Template, "liftId" | "mainName" | "accessories">, lifts: BoardLift[], week: number): string {
  const lift = t.liftId ? lifts.find((l) => l.id === t.liftId) : undefined;
  const lines: string[] = [];
  if (t.mainName.trim()) lines.push(mainLine(t.mainName, lift?.cells[week - 1]));
  for (const l of t.accessories.split("\n").map((x) => x.trim()).filter(Boolean)) lines.push(l);
  return lines.join("\n");
}

/** The exercise name at the start of a plan line: "Back squat 2 x 10 @ 80kg" → "Back squat". */
export function exerciseName(line: string): string {
  return line
    .replace(/^(super\s*set|giant\s*set|circuit)\s*:?\s*/i, "")
    .split(/\s+(?=\d)|\s*[:@(]/)[0]
    .trim();
}

/**
 * Saved sessions from recent weeks: one per session title (the newest copy), on its usual weekday,
 * with the line for a Block tab lift as the main line and the rest as accessories.
 */
export function templatesFromHistory(sessions: { day: string; title: string; notes: string; weekday: number }[], lifts: BoardLift[]): Omit<Template, "id">[] {
  const byTitle = new Map<string, typeof sessions>();
  for (const s of [...sessions].sort((a, b) => (a.day < b.day ? 1 : -1))) {
    const k = s.title.trim().toLowerCase();
    if (!k) continue;
    if (!byTitle.has(k)) byTitle.set(k, []);
    byTitle.get(k)!.push(s);
  }
  const out: Omit<Template, "id">[] = [];
  for (const list of byTitle.values()) {
    const newest = list[0];
    // The weekday it's done on most often (ties: the newest).
    const tally = new Map<number, number>();
    for (const s of list) tally.set(s.weekday, (tally.get(s.weekday) ?? 0) + 1);
    const weekday = [...tally.entries()].sort((a, b) => b[1] - a[1] || (a[0] === newest.weekday ? -1 : b[0] === newest.weekday ? 1 : 0))[0][0];
    const lines = newest.notes.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let liftId: string | null = null;
    let mainName = "";
    let mainAt = -1;
    lines.forEach((line, i) => {
      if (mainAt >= 0) return;
      const name = exerciseName(line);
      const lift = lifts.find((l) => counts(l, name));
      if (lift) {
        liftId = lift.id;
        mainName = name;
        mainAt = i;
      }
    });
    out.push({
      title: newest.title.trim(),
      kind: "strength",
      weekday,
      liftId,
      mainName,
      accessories: lines.filter((_, i) => i !== mainAt).join("\n"),
      position: 0,
    });
  }
  return out.sort((a, b) => a.weekday - b.weekday || a.title.localeCompare(b.title)).map((t, i) => ({ ...t, position: i }));
}

// ---------- what kind of day each session makes ----------

const HARD_RUN = /tempo|speed|interval|threshold|reps?\b|fartlek|hills?\b|simmer|race|progression|track|vo2|strides/i;
const EASY_RUN = /\b(easy|recovery|long run|steady|shake ?out|jog)\b/i;

/** A run that's a hard effort: reps, a tempo, a named speed session. Easy and long runs aren't. */
export function isHardRun(title: string, notes: string): boolean {
  if (EASY_RUN.test(title) && !HARD_RUN.test(title)) return false;
  if (HARD_RUN.test(title)) return true;
  const parts = parsePlanParts(notes);
  return isStructured(parts) && parts.some((p) => p.type === "work" && (p.rep || p.target));
}

/** A lifting session that loads the legs heavily: squats, deadlifts, lunges, or titled lower/legs. */
export function isHeavyLegs(title: string, notes: string): boolean {
  if (/\b(lower|legs?)\b/i.test(title)) return true;
  return /\b(squat|deadlift|lunge|split squat|leg press)/i.test(notes);
}

export type DayLoad = { hardRun: boolean; legs: boolean; wod: boolean; lifts: number; runs: number; items: number };

export function dayLoad(items: PlanItem[]): DayLoad {
  return {
    hardRun: items.some((i) => i.kind === "run" && isHardRun(i.title, i.notes)),
    legs: items.some((i) => i.kind === "strength" && isHeavyLegs(i.title, i.notes)),
    wod: items.some((i) => i.kind === "wod"),
    lifts: items.filter((i) => i.kind === "strength").length,
    runs: items.filter((i) => i.kind === "run").length,
    items: items.length,
  };
}

const hard = (d: DayLoad) => d.hardRun || d.wod || d.legs;

export type Totals = { runKm: number; runs: number; lifts: number; wods: number; hardDays: number; restDays: number };

export function weekTotals(days: string[], items: PlanItem[]): Totals {
  const loads = days.map((d) => dayLoad(items.filter((i) => i.day === d)));
  return {
    runKm: items.filter((i) => i.kind === "run").reduce((t, i) => t + (plannedKm(i.title, i.notes) ?? 0), 0),
    runs: items.filter((i) => i.kind === "run").length,
    lifts: items.filter((i) => i.kind === "strength").length,
    wods: items.filter((i) => i.kind === "wod").length,
    hardDays: loads.filter(hard).length,
    restDays: loads.filter((l) => l.items === 0).length,
  };
}

/** Things worth a second look in a week's plan, in plain words. `days` is Monday to Sunday. */
export function planWarnings(days: string[], items: PlanItem[], opts: { dayName: (d: string) => string; lastWeekKm?: number | null; nextMonday?: PlanItem[] }): string[] {
  const out: string[] = [];
  const at = (d: string) => items.filter((i) => i.day === d);
  const loads = days.map((d) => dayLoad(at(d)));
  const first = (d: string, test: (i: PlanItem) => boolean) => at(d).find(test)?.title ?? "";
  const legsOf = (d: string) => first(d, (i) => i.kind === "strength" && isHeavyLegs(i.title, i.notes));
  const hardRunOf = (d: string) => first(d, (i) => i.kind === "run" && isHardRun(i.title, i.notes));

  days.forEach((d, i) => {
    const l = loads[i];
    if (l.legs && l.hardRun) out.push(`${opts.dayName(d)}: ${legsOf(d)} on the same day as ${hardRunOf(d)}. Heavy legs and a hard run together.`);
    const next = days[i + 1];
    if (l.legs && next && loads[i + 1].hardRun) out.push(`${opts.dayName(d)}: ${legsOf(d)} the day before ${hardRunOf(next)} (${opts.dayName(next)}). Your legs may be tired for it.`);
    if (l.lifts > 1) out.push(`${opts.dayName(d)}: ${l.lifts} lifting sessions on one day.`);
  });
  // Heavy legs on Sunday before a hard run next Monday.
  const sun = days[6];
  if (sun && loads[6].legs && opts.nextMonday?.some((i) => i.kind === "run" && isHardRun(i.title, i.notes)))
    out.push(`${opts.dayName(sun)}: ${legsOf(sun)} the day before next Monday's hard run.`);

  let streak = 0;
  for (let i = 0; i < days.length; i++) {
    streak = hard(loads[i]) ? streak + 1 : 0;
    if (streak === 3) out.push(`Three hard days in a row from ${opts.dayName(days[i - 2])}.`);
  }
  if (items.length && loads.every((l) => l.items > 0)) out.push("No rest day this week.");
  const t = weekTotals(days, items);
  if (opts.lastWeekKm && opts.lastWeekKm >= 10 && t.runKm > opts.lastWeekKm * 1.2)
    out.push(`Running goes up to ${Math.round(t.runKm)} km from ${Math.round(opts.lastWeekKm)} km last week (more than 20% more).`);
  return out;
}

/** What a card shows under its title: a run's main set (not its warm-up), a session's first lines. */
export function summary(i: Pick<PlanItem, "kind" | "notes">) {
  const lines = i.notes.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (i.kind === "strength") return lines.slice(0, 1).join("");
  const main = i.kind === "run" ? lines.filter((l) => !/warm[\s-]*up|cool[\s-]*down|warm[\s-]*down|\bWU\b|\bWD\b|\bCD\b/i.test(l)) : lines;
  return (main.length ? main : lines).slice(0, 2).join("\n");
}
