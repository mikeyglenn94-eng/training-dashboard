/**
 * Strength block planning engine. Pure functions only (no database), so it can be
 * tested on its own. A block is N weeks; each lift plots a straight course from its
 * start e1RM to its goal e1RM and every set's weight is a % of that week's course.
 */

export type Role = "ascending" | "top" | "back-off" | "straight" | "warm-up" | "test";
export type SetSpec = { reps: number; role: Role };
export type Family = "pyramid" | "straight" | "topset" | "power" | "custom";
export type Phase = { weeks: number[]; scheme: SetSpec[] };
export type Override = { weight?: number; reps?: number };
/** A re-plot: from `week` on, the course runs from `e1rm` at `fromWeek` to `goal`. */
export type Knot = { week: number; fromWeek: number; e1rm: number; goal: number; prevGoal: number };

export type BlockLift = {
  id: string;
  name: string;
  allTime1RM: number | null;
  startMode: "e1rm" | "anchors" | "history";
  startE1RM: number | null;
  goalE1RM: number | null;
  goalWeek: number;
  finalWeekMode: "train" | "test";
  family: Family;
  phasesOn: boolean;
  phases: Phase[];
  /** Week 1 weights per set, as entered. */
  w1Anchors?: (number | null)[] | null;
  /** Plate sizes for this lift (per side), overriding the global list. */
  plates?: number[] | null;
  /** "week:slot" -> manual weight/reps. Never touched by re-planning. */
  overrides: Record<string, Override>;
  knots: Knot[];
  dismissed: string[];
};

export type Block = { id: number; name: string; startDay: string; weeks: number; lifts: BlockLift[] };

export type BlockSettings = { bar: number; plates: number[]; repPct: Record<string, number> };

export const DEFAULT_SETTINGS: BlockSettings = {
  bar: 20,
  plates: [25, 20, 15, 10, 5, 2.5, 2, 1.5, 1, 0.5],
  repPct: { 12: 65, 10: 68, 8: 74, 6: 80, 5: 82, 4: 85, 3: 88, 2: 92, 1: 95 },
};

export const FAMILIES: { id: Family; label: string; start: string }[] = [
  { id: "pyramid", label: "Pyramid", start: "10-8-6-4" },
  { id: "straight", label: "Straight sets", start: "5x5" },
  { id: "topset", label: "Top set + back-off", start: "1x5+3x8" },
  { id: "power", label: "Power", start: "5x3" },
  { id: "custom", label: "Custom", start: "4x6" },
];

const KNOWN_LADDERS: { family: Family; ladder: string[] }[] = [
  { family: "pyramid", ladder: ["10-8-6-4", "8-6-4-3", "6-4-3-2"] },
  { family: "straight", ladder: ["5x5", "5x4", "5x3"] },
  { family: "straight", ladder: ["3x8", "4x6", "5x4"] },
  { family: "topset", ladder: ["1x5+3x8", "1x3+3x6", "1x2+3x5"] },
  { family: "power", ladder: ["5x3", "6x2", "8x1"] },
];

export const DEFAULT_LIFTS: { name: string; family: Family; scheme: string }[] = [
  { name: "Box Squat", family: "pyramid", scheme: "10-8-6-4" },
  { name: "Bench Press", family: "straight", scheme: "5x5" },
  { name: "Deadlift", family: "topset", scheme: "1x5+3x8" },
  { name: "Power Clean", family: "power", scheme: "5x3" },
  { name: "Bent Over Row", family: "straight", scheme: "3x8" },
];

export const ROLE_LABEL: Record<Role, string> = {
  ascending: "Build",
  top: "Top",
  "back-off": "Back-off",
  straight: "Work",
  "warm-up": "Warm-up",
  test: "1RM test",
};

/* ---------- small helpers ---------- */

export function epley(weight: number, reps: number) {
  return reps <= 1 ? weight : weight * (1 + reps / 30);
}

/** Lower-case letters only, so "Box squat" and "box-squat" match. */
export function nameKey(name: string) {
  return name.toLowerCase().replace(/[^a-z]/g, "");
}

export function newId() {
  return Math.random().toString(36).slice(2, 10);
}

/* ---------- schemes ---------- */

function defaultRoles(reps: number[], family: Family, groups: number[][]): Role[] {
  if (groups.length === 2 && groups[0].length === 1 && groups[1].length > 1) {
    return reps.map((_, i) => (i === 0 ? "top" : "back-off"));
  }
  const allSame = reps.every((r) => r === reps[0]);
  if (allSame || family === "straight" || family === "power") return reps.map(() => "straight");
  // A pyramid builds up to its heaviest (fewest reps) set.
  const minR = Math.min(...reps);
  const topIdx = reps.lastIndexOf(minR);
  return reps.map((_, i) => (i === topIdx ? "top" : i > topIdx ? "back-off" : "ascending"));
}

/** Read "10-8-6-4", "5x5", "1x5+3x8" or "5×3". Returns null if it makes no sense. */
export function parseScheme(text: string, family: Family = "custom"): SetSpec[] | null {
  const t = text.replace(/×/g, "x").replace(/\s/g, "").toLowerCase();
  if (!t) return null;
  const groups: number[][] = [];
  for (const part of t.split("+")) {
    const sx = part.match(/^(\d{1,2})x(\d{1,2})$/);
    if (sx) {
      const n = Number(sx[1]);
      const r = Number(sx[2]);
      if (n < 1 || n > 12 || r < 1 || r > 30) return null;
      groups.push(Array(n).fill(r));
      continue;
    }
    const list = part.split(/[-/,]/).map(Number);
    if (!list.length || list.some((r) => !Number.isInteger(r) || r < 1 || r > 30)) return null;
    groups.push(list);
  }
  const reps = groups.flat();
  if (!reps.length || reps.length > 12) return null;
  const roles = defaultRoles(reps, family, groups);
  return reps.map((r, i) => ({ reps: r, role: roles[i] }));
}

/** "10-8-6-4", "5×5" or "1×5 + 3×8". */
export function formatScheme(s: SetSpec[]): string {
  const groups: { reps: number; role: Role; n: number }[] = [];
  for (const x of s) {
    const g = groups[groups.length - 1];
    if (g && g.reps === x.reps && g.role === x.role) g.n++;
    else groups.push({ reps: x.reps, role: x.role, n: 1 });
  }
  if (groups.length > 1 && groups.every((g) => g.n === 1)) return groups.map((g) => g.reps).join("-");
  return groups.map((g) => `${g.n}×${g.reps}`).join(" + ");
}

const sameReps = (a: SetSpec[], b: SetSpec[]) => a.length === b.length && a.every((x, i) => x.reps === b[i].reps);

/** Give a scheme the starting scheme's roles, slot by slot (extra slots copy the last). */
function withRoles(s: SetSpec[], roles: Role[]): SetSpec[] {
  return s.map((x, i) => ({ reps: x.reps, role: roles[Math.min(i, roles.length - 1)] }));
}

/** One step down the ladder: fewer reps, or more sets once reps are already low. */
export function nextScheme(s: SetSpec[]): SetSpec[] {
  if (s.every((x) => x.reps <= 3)) {
    const extra = Math.max(1, Math.ceil(s.length * 0.2));
    const reps = Math.max(1, s[0].reps - 1);
    const out = s.map((x) => ({ ...x, reps: Math.max(1, x.reps - 1) }));
    for (let i = 0; i < extra && out.length < 12; i++) out.push({ ...s[s.length - 1], reps });
    return out;
  }
  return s.map((x) => ({
    ...x,
    reps: x.reps > 3 ? Math.max(1, Math.min(x.reps - 1, Math.round(x.reps * 0.8))) : Math.max(1, x.reps - 1),
  }));
}

/** The proposed scheme for each phase, starting from `start`. Keeps the family's shape. */
export function proposeLadder(start: SetSpec[], phases: number, family: Family): SetSpec[][] {
  const roles = start.map((x) => x.role);
  const known = KNOWN_LADDERS.find((k) => {
    const first = parseScheme(k.ladder[0], k.family);
    return first && sameReps(first, start);
  });
  const out: SetSpec[][] = [start];
  for (let i = 1; i < phases; i++) {
    const k = known?.ladder[i] ? parseScheme(known.ladder[i], family) : null;
    out.push(k ? withRoles(k, roles) : nextScheme(out[i - 1]));
  }
  return out;
}

/** Split weeks 1..n into `count` runs of (nearly) equal length. */
export function splitWeeks(n: number, count: number): number[][] {
  const c = Math.max(1, Math.min(count, n));
  const out: number[][] = [];
  let w = 1;
  for (let i = 0; i < c; i++) {
    const len = Math.floor(n / c) + (i < n % c ? 1 : 0);
    out.push(Array.from({ length: len }, (_, j) => w + j));
    w += len;
  }
  return out;
}

/** Weeks that are trained (the test week, if any, is not). */
export function trainingWeeks(l: BlockLift, weeks: number) {
  return l.finalWeekMode === "test" ? Math.min(l.goalWeek, weeks) - 1 : weeks;
}

export function buildPhases(start: SetSpec[], l: Pick<BlockLift, "family" | "phasesOn" | "finalWeekMode" | "goalWeek">, weeks: number, count = 3): Phase[] {
  const n = Math.max(1, l.finalWeekMode === "test" ? Math.min(l.goalWeek, weeks) - 1 : weeks);
  const split = splitWeeks(n, l.phasesOn ? count : 1);
  const ladder = proposeLadder(start, split.length, l.family);
  return split.map((w, i) => ({ weeks: w, scheme: ladder[i] }));
}

export function isTestWeek(l: BlockLift, w: number) {
  return l.finalWeekMode === "test" && w === l.goalWeek;
}

export function phaseIndex(l: BlockLift, w: number): number {
  const i = l.phases.findIndex((p) => p.weeks.includes(w));
  if (i >= 0) return i;
  // Weeks past the last phase (e.g. after the goal week) keep the last scheme.
  let best = -1;
  l.phases.forEach((p, j) => { if (p.weeks.length && Math.max(...p.weeks) < w) best = j; });
  return best >= 0 ? best : 0;
}

export function schemeFor(l: BlockLift, w: number): SetSpec[] {
  return l.phases[phaseIndex(l, w)]?.scheme ?? [];
}

/* ---------- course ---------- */

/** The planned e1RM for week w. */
export function courseAt(l: BlockLift, w: number): number {
  const start = l.startE1RM ?? 0;
  const g = Math.max(1, l.goalWeek);
  const knot = [...l.knots].sort((a, b) => a.week - b.week).filter((k) => k.week <= w).pop();
  // Which segment we are on: before any re-plot it runs to the goal that applied at the time.
  const nextKnot = [...l.knots].sort((a, b) => a.week - b.week).find((k) => k.week > w);
  const goal = nextKnot ? nextKnot.prevGoal : l.goalE1RM ?? start;
  const from = knot ? { w: knot.fromWeek, v: knot.e1rm } : { w: 1, v: start };
  if (w >= g) return goal;
  if (g <= from.w) return goal;
  return from.v + ((goal - from.v) * (w - from.w)) / (g - from.w);
}

/* ---------- intensity ---------- */

/** % of e1RM for a rep count, filling gaps in the table by straight-line interpolation. */
export function pctFor(reps: number, table: Record<string, number>): number {
  const pts = Object.entries(table)
    .map(([r, p]) => [Number(r), Number(p)] as const)
    .filter(([r, p]) => Number.isFinite(r) && Number.isFinite(p))
    .sort((a, b) => a[0] - b[0]);
  if (!pts.length) return 75;
  const exact = pts.find(([r]) => r === reps);
  if (exact) return exact[1];
  if (reps < pts[0][0]) return pts[0][1];
  const last = pts[pts.length - 1];
  if (reps > last[0]) {
    const prev = pts[pts.length - 2] ?? last;
    const slope = prev[0] === last[0] ? 1.5 : (prev[1] - last[1]) / (last[0] - prev[0]);
    return Math.max(40, last[1] - slope * (reps - last[0]));
  }
  for (let i = 1; i < pts.length; i++) {
    const [r1, p1] = pts[i - 1];
    const [r2, p2] = pts[i];
    if (reps < r2) return p1 + ((p2 - p1) * (reps - r1)) / (r2 - r1);
  }
  return last[1];
}

export function platesOf(l: BlockLift, s: BlockSettings) {
  return l.plates?.length ? l.plates : s.plates;
}

export function increment(l: BlockLift, s: BlockSettings) {
  const p = platesOf(l, s);
  return 2 * Math.min(...p);
}

function roundTo(x: number, inc: number) {
  return Math.round(Math.round(x / inc) * inc * 1000) / 1000;
}

/** Fraction of e1RM for each set in a scheme. */
export function slotPcts(l: BlockLift, scheme: SetSpec[], s: BlockSettings): number[] {
  const tbl = (r: number) => pctFor(r, s.repPct) / 100;
  const w1 = l.phases[0]?.scheme ?? scheme;
  const start = l.startE1RM ?? 0;
  const offsets: (number | null)[] = w1.map((x, i) => {
    const a = l.w1Anchors?.[i];
    return a && start > 0 ? a / start - tbl(x.reps) : null;
  });
  const pcts = scheme.map((x, i) => {
    let off = offsets[i];
    if (off == null) {
      // New sets (e.g. 5x3 -> 6x2): borrow the offset of the last set with the same role.
      for (let j = offsets.length - 1; j >= 0; j--) {
        if (offsets[j] != null && w1[j].role === x.role) { off = offsets[j]; break; }
      }
    }
    return tbl(x.reps) + (off ?? 0);
  });
  // Back-off sets always stay lighter than the top set.
  const tops = pcts.filter((_, i) => scheme[i].role === "top");
  const nonBack = pcts.filter((_, i) => scheme[i].role !== "back-off");
  const top = tops.length ? Math.max(...tops) : nonBack.length ? Math.max(...nonBack) : null;
  return pcts.map((p, i) => (scheme[i].role === "back-off" && top != null ? Math.min(p, top - 0.05) : p));
}

export type PlannedSet = {
  week: number;
  slot: number;
  reps: number;
  weight: number;
  projected: { reps: number; weight: number };
  role: Role;
  override: boolean;
};

/** Every planned set for one week. */
export function plannedWeek(l: BlockLift, w: number, s: BlockSettings): PlannedSet[] {
  if (l.startE1RM == null || l.goalE1RM == null) return [];
  const inc = increment(l, s);
  const course = courseAt(l, w);
  let specs: SetSpec[];
  let pcts: number[];
  if (isTestWeek(l, w)) {
    specs = [
      { reps: 1, role: "warm-up" },
      { reps: 1, role: "warm-up" },
      { reps: 1, role: "warm-up" },
      { reps: 1, role: "test" },
    ];
    pcts = [0.85, 0.91, 0.96, 1];
  } else {
    specs = schemeFor(l, w);
    pcts = slotPcts(l, specs, s);
  }
  const weights = pcts.map((p) => Math.max(s.bar, roundTo(course * p, inc)));
  // Rounding must not put a back-off set level with the top set.
  const topW = Math.max(0, ...weights.filter((_, i) => specs[i].role === "top"));
  specs.forEach((x, i) => {
    if (x.role === "back-off" && topW && weights[i] >= topW) weights[i] = Math.max(s.bar, topW - inc);
  });
  return specs.map((x, i) => {
    const ov = l.overrides[`${w}:${i}`];
    return {
      week: w,
      slot: i,
      reps: ov?.reps ?? x.reps,
      weight: ov?.weight ?? weights[i],
      projected: { reps: x.reps, weight: weights[i] },
      role: x.role,
      override: !!ov && (ov.weight != null || ov.reps != null),
    };
  });
}

export function plannedAll(l: BlockLift, weeks: number, s: BlockSettings): PlannedSet[][] {
  return Array.from({ length: weeks }, (_, i) => plannedWeek(l, i + 1, s));
}

export function volume(sets: { weight: number | null; reps: number | null }[]) {
  return sets.reduce((t, x) => t + (x.weight ?? 0) * (x.reps ?? 0), 0);
}

/* ---------- plates ---------- */

/** Per-side plates, largest first. `exact` is false if the weight cannot be loaded. */
export function plateBreakdown(weight: number, bar: number, plates: number[]) {
  let rest = Math.round(((weight - bar) / 2) * 1000);
  if (rest < 0) return { perSide: [] as number[], exact: false, below: true };
  const sizes = [...plates].map((p) => Math.round(p * 1000)).filter((p) => p > 0).sort((a, b) => b - a);
  const perSide: number[] = [];
  for (const p of sizes) {
    while (rest >= p) {
      perSide.push(p / 1000);
      rest -= p;
    }
  }
  return { perSide, exact: rest === 0, below: false };
}

export function plateText(weight: number, bar: number, plates: number[]) {
  const b = plateBreakdown(weight, bar, plates);
  if (b.below) return "lighter than the bar";
  if (!b.perSide.length) return b.exact ? "empty bar" : "can't load exactly";
  return `per side: ${b.perSide.join(" · ")}${b.exact ? "" : " (can't load exactly)"}`;
}

/* ---------- feasibility ---------- */

export type Feasibility = { kgPerWeek: number; pctPerWeek: number; rating: "conservative" | "moderate" | "aggressive" | "unrealistic"; returning: boolean };

export function feasibility(l: Pick<BlockLift, "startE1RM" | "goalE1RM" | "goalWeek" | "allTime1RM">): Feasibility | null {
  if (!l.startE1RM || !l.goalE1RM) return null;
  const weeks = Math.max(1, l.goalWeek - 1);
  const kg = (l.goalE1RM - l.startE1RM) / weeks;
  const pct = (kg / l.startE1RM) * 100;
  const rating = pct < 1 ? "conservative" : pct <= 1.5 ? "moderate" : pct <= 2.5 ? "aggressive" : "unrealistic";
  return { kgPerWeek: kg, pctPerWeek: pct, rating, returning: !!l.allTime1RM && l.goalE1RM <= l.allTime1RM };
}

/* ---------- tracking ---------- */

export type LoggedSession = { day: string; week: number; plannedId: number | null; sets: { weight: number | null; reps: number | null }[] };

export type SessionCheck = { session: LoggedSession; hit: boolean; exceeded: boolean; ratio: number | null };

/** Did a logged session hit every planned set (weight and reps)? */
export function checkSession(planned: PlannedSet[], sess: LoggedSession): SessionCheck {
  let hit = planned.length > 0;
  let exceeded = false;
  const ratios: number[] = [];
  planned.forEach((p, i) => {
    const a = sess.sets[i];
    if (!a || a.reps == null || a.weight == null) { hit = false; return; }
    if (a.reps < p.reps || a.weight < p.weight - 0.01) hit = false;
    if (a.weight > p.weight + 0.01 || a.reps > p.reps) exceeded = true;
    if (a.reps > 0 && a.reps <= 12 && p.weight > 0) ratios.push(epley(a.weight, a.reps) / epley(p.weight, p.reps));
  });
  const ratio = ratios.length ? ratios.reduce((x, y) => x + y, 0) / ratios.length : null;
  return { session: sess, hit, exceeded: hit && exceeded, ratio };
}

export type Status = "ahead" | "on plan" | "behind" | "not started";

/** Status from the latest week with logs: planned sets hit or not (not e1RM vs course). */
export function liftStatus(checks: SessionCheck[]): Status {
  if (!checks.length) return "not started";
  const lastWeek = Math.max(...checks.map((c) => c.session.week));
  const wk = checks.filter((c) => c.session.week === lastWeek);
  if (wk.some((c) => !c.hit)) return "behind";
  if (wk.some((c) => c.exceeded)) return "ahead";
  return "on plan";
}

/** Best Epley e1RM logged each week (null where nothing was logged). */
export function weeklyE1RM(sessions: LoggedSession[], weeks: number): (number | null)[] {
  const out: (number | null)[] = Array(weeks).fill(null);
  for (const s of sessions) {
    for (const x of s.sets) {
      if (!x.weight || !x.reps || x.reps > 12) continue;
      const e = epley(x.weight, x.reps);
      const i = s.week - 1;
      if (i >= 0 && i < weeks && (out[i] == null || e > out[i]!)) out[i] = e;
    }
  }
  return out;
}

export type RecKind = "stall" | "ahead" | "off";
export type Rec = {
  id: string;
  kind: RecKind;
  title: string;
  body: string;
  actions: { action: "advance" | "raise" | "replot" | "adjust"; label: string }[];
  fromWeek: number;
  implied?: number;
};

export function canAdvance(l: BlockLift, fromWeek: number, weeks: number) {
  const last = l.phases.length - 1;
  for (let w = fromWeek; w <= weeks; w++) {
    if (isTestWeek(l, w)) continue;
    if (phaseIndex(l, w) < last) return true;
  }
  return false;
}

/** Move every week from `fromWeek` on one phase further down the ladder. */
export function advancePhases(l: BlockLift, fromWeek: number, weeks: number): Phase[] {
  const last = l.phases.length - 1;
  const lastTrain = trainingWeeks(l, weeks);
  const assign = new Map<number, number>();
  for (let w = 1; w <= lastTrain; w++) {
    const i = phaseIndex(l, w);
    assign.set(w, w >= fromWeek ? Math.min(last, i + 1) : i);
  }
  return l.phases.map((p, i) => ({ scheme: p.scheme, weeks: [...assign].filter(([, j]) => j === i).map(([w]) => w) }));
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/** At most one suggestion per lift. Never applied without the user accepting it. */
export function recommend(l: BlockLift, checks: SessionCheck[], currentWeek: number, weeks: number): Rec | null {
  if (!checks.length || l.startE1RM == null || l.goalE1RM == null) return null;
  const sorted = [...checks].sort((a, b) => (a.session.day < b.session.day ? -1 : 1));
  const lastWeek = sorted[sorted.length - 1].session.week;
  // Re-plan from the first week not yet logged (this week, if nothing is logged in it yet).
  const cur = Math.max(currentWeek - 1, lastWeek);
  const fromWeek = cur + 1;
  if (fromWeek > Math.min(weeks, l.goalWeek)) return null;
  const lastDay = sorted[sorted.length - 1].session.day;
  // One suggestion per new session: once accepted or dismissed, wait for the next log.
  if (l.dismissed.some((d) => d.endsWith(`:${lastDay}`))) return null;
  const slope = (l.goalE1RM - l.startE1RM) / Math.max(1, l.goalWeek - 1);
  const left = Math.max(1, l.goalWeek - cur);
  const two = sorted.slice(-2);
  const implied = (() => {
    const c = [...sorted].reverse().find((x) => x.ratio != null);
    return c ? courseAt(l, c.session.week) * c.ratio! : null;
  })();

  const offRec = (id: string, why: string): Rec | null => {
    if (implied == null) return null;
    const need = (l.goalE1RM! - implied) / left;
    const keepGoal = implied + slope * left;
    return {
      id, kind: "off", fromWeek, implied,
      title: "Off course",
      body: `${why} Your lifting points to an e1RM of about ${Math.round(implied)} kg. Re-plot from there to ${Math.round(l.goalE1RM!)} kg by week ${l.goalWeek} (${r1(need)} kg/week), or keep your current rate and aim for ${Math.round(keepGoal)} kg.`,
      actions: [
        { action: "replot", label: `Re-plot to ${Math.round(l.goalE1RM!)} kg` },
        { action: "adjust", label: `Goal ${Math.round(keepGoal)} kg` },
      ],
    };
  };

  // Stalling: planned reps missed two sessions in a row.
  if (two.length === 2 && two.every((c) => !c.hit)) {
    const id = `stall:${lastDay}`;
    {
      if (canAdvance(l, fromWeek, weeks)) {
        const next = schemeFor({ ...l, phases: advancePhases(l, fromWeek, weeks) }, fromWeek);
        return {
          id, kind: "stall", fromWeek,
          title: "Stalling",
          body: `You missed planned sets in your last 2 sessions. Move to the next phase early: ${formatScheme(next)} from week ${fromWeek}. Fewer reps per set makes the weights easier to hit.`,
          actions: [{ action: "advance", label: "Advance phase" }],
        };
      }
      const off = offRec(id, "You missed planned sets in your last 2 sessions.");
      if (off) return off;
    }
  }

  // Ahead: every planned set hit for 2+ weeks running.
  const weeksLogged = [...new Set(sorted.map((c) => c.session.week))].sort((a, b) => a - b);
  const lw = weeksLogged.slice(-2);
  if (lw.length === 2 && lw[1] - lw[0] === 1 && sorted.filter((c) => lw.includes(c.session.week)).every((c) => c.hit)) {
    const id = `ahead:${lastDay}`;
    {
      const actions: Rec["actions"] = [];
      if (canAdvance(l, fromWeek, weeks)) actions.push({ action: "advance", label: "Advance phase" });
      actions.push({ action: "raise", label: `+${r1(slope * 0.5)} kg/week` });
      return {
        id, kind: "ahead", fromWeek,
        title: "Ahead of plan",
        body: `You hit every planned set in weeks ${lw[0]} and ${lw[1]}. Move to the next phase early, or raise your weekly increase from ${r1(slope)} to ${r1(slope * 1.5)} kg/week (new goal ${Math.round(courseAt(l, cur) + slope * 1.5 * left)} kg).`,
        actions,
      };
    }
  }

  // Off course: the last two sessions were clearly heavier or lighter than planned.
  const rs = two.map((c) => c.ratio);
  if (two.length === 2 && rs.every((r) => r != null && r < 0.97)) return offRec(`off:${lastDay}`, "Your last 2 sessions were lighter than planned.");
  if (two.length === 2 && rs.every((r) => r != null && r > 1.03)) return offRec(`off:${lastDay}`, "Your last 2 sessions were heavier than planned.");
  return null;
}

/** Apply an accepted suggestion. Overrides are left alone. */
export function applyRec(l: BlockLift, rec: Rec, action: Rec["actions"][number]["action"], weeks: number): BlockLift {
  const goal = l.goalE1RM ?? 0;
  const start = l.startE1RM ?? 0;
  const cur = rec.fromWeek - 1;
  const slope = (goal - start) / Math.max(1, l.goalWeek - 1);
  const left = Math.max(1, l.goalWeek - cur);
  const next: BlockLift = { ...l, dismissed: [...l.dismissed, rec.id] };
  const knot = (e1rm: number, newGoal: number): BlockLift => ({
    ...next,
    goalE1RM: Math.round(newGoal * 10) / 10,
    knots: [...l.knots.filter((k) => k.week < rec.fromWeek), { week: rec.fromWeek, fromWeek: cur, e1rm, goal: newGoal, prevGoal: goal }],
  });
  if (action === "advance") return { ...next, phases: advancePhases(l, rec.fromWeek, weeks) };
  if (action === "raise") {
    const at = courseAt(l, cur);
    return knot(at, at + slope * 1.5 * left);
  }
  if (action === "replot" && rec.implied != null) return knot(rec.implied, goal);
  if (action === "adjust" && rec.implied != null) return knot(rec.implied, rec.implied + slope * left);
  return next;
}

/** Week number (1-based) of a day in the block; 0 if before it starts. */
export function weekOf(startDay: string, day: string): number {
  const [y1, m1, d1] = startDay.split("-").map(Number);
  const [y2, m2, d2] = day.split("-").map(Number);
  const diff = Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
  return diff < 0 ? 0 : Math.floor(diff / 7) + 1;
}

/** A new, not yet set up lift. */
export function blankLift(name: string, family: Family = "straight", scheme = "5x5", weeks = 6): BlockLift {
  const start = parseScheme(scheme, family) ?? parseScheme("5x5", "straight")!;
  const base = { family, phasesOn: true, finalWeekMode: "train" as const, goalWeek: weeks };
  return {
    id: newId(),
    name,
    allTime1RM: null,
    startMode: "e1rm",
    startE1RM: null,
    goalE1RM: null,
    ...base,
    phases: buildPhases(start, base, weeks),
    w1Anchors: null,
    plates: null,
    overrides: {},
    knots: [],
    dismissed: [],
  };
}
