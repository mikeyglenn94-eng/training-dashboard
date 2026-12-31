/**
 * A run broken down the way the plan is written (warm-up, each working rep, cool-down) instead of
 * the watch's 1 km laps. Pure: the plan text in, the run's second-by-second stream in, parts out.
 *
 * How the run is split:
 * - warm-up: the first N km (or minutes) of the run
 * - cool-down: the last N km (or minutes)
 * - each working part, in order: the fastest stretch of that length (5 min, 400 m, 6 km...) found
 *   soon after the previous one, so standing still or jogging between reps never counts
 * - blocks written one after another with no rest between them ("4k @ 4:30" then "4k @ 4:20") are
 *   one continuous stretch: it is found as a whole, then cut at the planned lengths
 */

export type Stream = { t: number[]; d: number[]; hr: (number | null)[] };

type Len = { kind: "dist"; m: number } | { kind: "time"; s: number };
type Range = { lo: number; hi: number } | null;

export type PlanPart =
  | { type: "warm" | "cool"; len: Len; target: Range }
  | {
      type: "work";
      len: Len;
      target: Range;
      rest: number;
      label: string;
      rep?: boolean;
      /** The line says easy / jog. With no target pace it is the warm-up or cool-down when it comes first or last. */
      easy?: boolean;
      /** A rep beyond the fewest planned ("4-5 x 600m": the 5th). Shown if it was run, never reported missing. */
      optional?: boolean;
      /** Which line of the plan a rep came from, so the reps of one set can be compared. */
      set?: number;
    };

type Work = Extract<PlanPart, { type: "work" }>;

export type Split = { distance_m: number; seconds: number; pace: number | null; hr: number | null };

export type Part = Split & {
  label: string;
  type: "warm" | "work" | "cool";
  target: Range;
  /** Each km of any part 2 km / 10 min or longer (warm-up and cool-down too), the last one partial. */
  splits?: Split[];
  /** A slow or stopped stretch of 20 s or more inside a working part: it may have swallowed a rest. */
  slowPatch?: boolean;
  /** The planned length of a working part, so one that came out short can be flagged. */
  planned?: Len;
};

const num = (s: string) => Number(s.replace(",", "."));

// "2k WU", "2k WD", "2k CD" as well as written out.
const WARM = /warm[\s-]*up|\bWU\b/i;
const COOL = /cool[\s-]*down|warm[\s-]*down|\bWD\b|\bCD\b/i;

function lenOf(line: string): Len | null {
  // Not the "15" of a pace like 5:15min/km, nor a speed like 11.4 km/h.
  const dist = /(?<![:\d.,])(\d+(?:[.,]\d+)?)\s*(km|k|m)\b(?!\s*\/)/i.exec(line);
  const time = /(?<![:\d.,])(\d+(?:[.,]\d+)?)\s*(mins?|minutes?|secs?|seconds?|s)\b(?!\s*\/)/i.exec(line);
  // The first one written wins ("2k warm up" vs "10 min warm up").
  if (dist && (!time || dist.index < time.index)) {
    const v = num(dist[1]);
    return { kind: "dist", m: /^m$/i.test(dist[2]) ? v : v * 1000 };
  }
  if (time) return { kind: "time", s: num(time[1]) * (/^(s|secs?|seconds?)$/i.test(time[2]) ? 1 : 60) };
  return null;
}

/**
 * The target pace on a line, in seconds per km. Written every way it has turned up in a plan:
 * "4:15/km", "4:20-4:30min/km", "5:15 per km", "4min/km", and with no "/km" at all after an @ or
 * "at" ("6k @ 4:15-4:25", "4k @ 4:30") or as a bare range ("6k 4:15-4:25").
 */
function paceRange(line: string): Range {
  const range = (a: number, b: number): Range => ({ lo: Math.min(a, b), hi: Math.max(a, b) });
  let m = /(\d{1,2}):(\d{2})\s*(?:[-–]\s*(\d{1,2}):(\d{2}))?\s*(?:min)?\s*(?:\/|per\s*)\s*km/i.exec(line);
  if (m) {
    const a = Number(m[1]) * 60 + Number(m[2]);
    return range(a, m[3] ? Number(m[3]) * 60 + Number(m[4]) : a);
  }
  // Whole minutes: "2k @ 4min/km".
  m = /(?<![:\d.,])(\d)\s*mins?\s*(?:\/|per\s*)\s*km/i.exec(line);
  if (m) return range(Number(m[1]) * 60, Number(m[1]) * 60);
  // No "/km". Only a believable running pace (2:30 to 9:59 a km), and never a length of time
  // ("at 4:30 mins"), a time of day or a rest ("1:30-2:00 rest").
  const notATime = /^(?![\d:])(?!\s*(?:mins?|minutes?|secs?|seconds?|hours?|hrs?|am|pm|rest|off|recovery|jog|walk)\b)/i;
  const after = (x: RegExpExecArray | null) => (x && notATime.test(line.slice(x.index + x[0].length)) ? x : null);
  m = after(/(?:@|\bat\b|\bpace\b)\s*~?\s*(\d):(\d{2})(?:\s*[-–]\s*(\d):(\d{2}))?/i.exec(line)) ?? after(/(?<![\d:.,])(\d):(\d{2})\s*[-–]\s*(\d):(\d{2})/.exec(line));
  if (!m) return null;
  const a = Number(m[1]) * 60 + Number(m[2]);
  const b = m[3] ? Number(m[3]) * 60 + Number(m[4]) : a;
  const believable = (v: number) => v >= 150 && v < 600;
  return believable(a) && believable(b) ? range(a, b) : null;
}

/** Seconds of rest written on a line: "(90 sec off)", "60s rest between reps", "75-90 sec off" (the larger), "(90\" off)", "(2' rest)". */
function restOf(line: string): number {
  const m = /(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*(s|secs?|seconds?|mins?|minutes?|"|''|”|'|’)\s*(?:of\s+)?(off|rest|recovery|jog|walk)/i.exec(line);
  if (!m) return 0;
  const v = num(m[2] ?? m[1]);
  return /^(m|'|’)$|^m/i.test(m[3]) ? v * 60 : v;
}

const lenLabel = (l: Len) =>
  l.kind === "dist" ? (l.m >= 1000 ? `${+(l.m / 1000).toFixed(2)} km` : `${Math.round(l.m)} m`) : l.s >= 60 ? `${+(l.s / 60).toFixed(1)} min` : `${l.s} s`;

/** The plan's parts, in order. Rest-only lines add rest to the part before. */
export function parsePlanParts(text: string): PlanPart[] {
  const out: PlanPart[] = [];
  let set = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    // Notes like "(approx. 10k total volume)" aren't part of the workout.
    if (!line || /^\(.*\)$/.test(line) || /\b(approx|total|volume|in total)\b/i.test(line)) continue;
    // "4 x 1k", and "4-5 x 600m": the fewest are expected, the rest are shown if they were run.
    const reps = /(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\s*[x×]\s*(\d+(?:[.,]\d+)?\s*(?:km|k|m|mins?|minutes?|secs?|seconds?|s)\b)/i.exec(line);
    const isRestLine = /\b(rest|off|recovery)\b/i.test(line) && !reps && !WARM.test(line) && !COOL.test(line) && !paceRange(line);
    if (isRestLine) {
      const r = restOf(line) || (lenOf(line)?.kind === "time" ? (lenOf(line) as { s: number }).s : 0);
      const last = out[out.length - 1];
      if (last?.type === "work") last.rest += r;
      continue;
    }
    const isCool = COOL.test(line);
    if (isCool || WARM.test(line)) {
      const len = lenOf(line);
      if (len) out.push({ type: isCool ? "cool" : "warm", len, target: paceRange(line) });
      continue;
    }
    if (reps) {
      const len = lenOf(reps[3]);
      if (!len) continue;
      const a = Number(reps[1]);
      const b = reps[2] ? Number(reps[2]) : a;
      const few = Math.min(a, b, 30);
      const n = Math.min(Math.max(a, b), 30);
      set++;
      for (let i = 1; i <= n; i++)
        out.push({ type: "work", len, target: paceRange(line), rest: restOf(line), label: `Rep ${i} of ${few === n ? n : `${few}-${n}`} · ${lenLabel(len)}`, rep: true, set, ...(i > few ? { optional: true } : {}) });
      continue;
    }
    const len = lenOf(line);
    if (len) out.push({ type: "work", len, target: paceRange(line), rest: restOf(line), label: lenLabel(len), ...(/\b(easy|jog|jogging|gentle|relaxed)\b/i.test(line) ? { easy: true } : {}) });
  }
  // A session with harder running in it starts with a warm-up and ends with a cool-down. When they
  // aren't named ("2k easy" / "2k"), a plain first or last line with no target pace is taken as one:
  // around reps, around anything with a target pace ("2.5k easy / 6k @ 4:15-4:25 / 2.5k easy"), or
  // when the line says easy and another line doesn't ("2k easy / 5k tempo / 2k easy").
  const work = out.filter((p): p is Work => p.type === "work");
  const plain = (p: PlanPart | undefined): p is Work => p?.type === "work" && !p.rep && !p.target;
  const around = (p: Work) => (work.some((q) => q.rep) && work.length >= 2) || work.some((q) => q.target) || (!!p.easy && work.some((q) => !q.easy));
  const first = out[0];
  const last = out.length - 1;
  const end = out[last];
  if (out.length >= 2 && !out.some((p) => p.type === "warm") && plain(first) && around(first)) out[0] = { type: "warm", len: first.len, target: null };
  if (last > 0 && !out.some((p) => p.type === "cool") && plain(end) && around(end)) out[last] = { type: "cool", len: end.len, target: null };
  return out;
}

/**
 * Things that suggest the breakdown is off, in plain words, shown under it on the run page so a
 * wrong split is never shown as if it were right.
 */
export function checkBreakdown(plan: PlanPart[], parts: Part[], ranM?: number): string[] {
  const out: string[] = [];
  // Reps beyond the fewest planned ("4-5 x 600m") aren't missing if they weren't run.
  const planWork = plan.filter((p): p is Work => p.type === "work" && !p.optional);
  const work = parts.filter((p) => p.type === "work");
  const reps = planWork.some((p) => p.rep) && planWork.length >= 2;
  if (reps && !plan.some((p) => p.type === "warm")) out.push("Couldn't tell which line of the plan is the warm-up, so it may be counted as a rep.");
  if (reps && !plan.some((p) => p.type === "cool")) out.push("Couldn't tell which line of the plan is the cool-down.");
  if (work.length < planWork.length) out.push(`Found ${work.length} of the ${planWork.length} planned ${planWork.length === 1 ? "parts" : "reps"} in the run.`);
  const easy = parts.filter((p) => p.type !== "work" && p.pace != null).map((p) => p.pace as number);
  const easiest = easy.length ? Math.min(...easy) : null;
  for (const p of work) {
    if (easiest != null && p.pace != null && p.pace > easiest + 5) out.push(`${p.label} came out slower than the warm-up or cool-down, so it may include some rest.`);
    else if (p.slowPatch) out.push(`${p.label} has a slow or stopped stretch inside it, so it may include some rest.`);
  }
  // A part that came out shorter than planned without being marked cut short ("6 km" shown as 5.88 km).
  for (const p of work) {
    if (!p.planned || p.label.includes("cut short")) continue;
    const got = p.planned.kind === "dist" ? p.distance_m : p.seconds;
    const want = p.planned.kind === "dist" ? p.planned.m : p.planned.s;
    if (got < want * 0.985) out.push(`${p.label} came out as ${p.planned.kind === "dist" ? `${(got / 1000).toFixed(2)} km` : `${Math.round(got)} s`}, shorter than planned, so the split may be off.`);
  }
  // A part marked cut short on a run that was as long as the whole plan: the run wasn't cut short, the split is off.
  const cut = parts.find((p) => p.label.includes("cut short"));
  const lens = plan.filter((p) => p.type !== "work" || !p.optional).map((p) => p.len);
  if (cut && ranM != null && lens.length && lens.every((l) => l.kind === "dist")) {
    const total = lens.reduce((a, l) => a + (l.kind === "dist" ? l.m : 0), 0);
    if (ranM >= total * 0.97) out.push(`The run was as long as the plan, but ${cut.label.replace(" · cut short", "")} came out cut short, so the split is probably off.`);
  }
  return out;
}

/** 20 s or more inside i..j at under 60% of that stretch's average speed. */
function hasSlowPatch(s: Stream, i: number, j: number): boolean {
  const avg = (s.d[j] - s.d[i]) / Math.max(s.t[j] - s.t[i], 1);
  let slow = 0;
  for (let k = i + 1; k <= j; k++) {
    const dt = s.t[k] - s.t[k - 1];
    const raw = s.d[k] - s.d[k - 1];
    if (dt > 0 && raw / dt < avg * 0.6) slow += dt;
  }
  return slow >= 20;
}

/** A part long enough to want both its overall pace and each km: 2 km or more, or 10 minutes or more. */
const isLong = (len: Len) => (len.kind === "dist" ? len.m >= 2000 : len.s >= 600);

/** Worth breaking down: anything with reps, a warm-up/cool-down around the main part, or one long block (for its km). */
export function isStructured(parts: PlanPart[]) {
  return (parts.length >= 2 && parts.some((p) => p.type !== "work" || parts.filter((q) => q.type === "work").length > 1)) || parts.some((p) => p.type === "work" && isLong(p.len));
}

// ---------- splitting the stream ----------

function firstAtOrAfter(arr: number[], from: number, value: number) {
  let lo = from;
  let hi = arr.length - 1;
  if (arr[hi] < value) return -1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] >= value) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

function stats(s: Stream, i: number, j: number) {
  const dist = s.d[j] - s.d[i];
  const secs = s.t[j] - s.t[i];
  let sum = 0;
  let w = 0;
  for (let k = i + 1; k <= j; k++) {
    const h = s.hr[k];
    if (h != null && h > 0) {
      const dt = s.t[k] - s.t[k - 1];
      sum += h * dt;
      w += dt;
    }
  }
  return { distance_m: dist, seconds: secs, pace: dist > 50 ? secs / (dist / 1000) : null, hr: w ? sum / w : null };
}

/** End index of a stretch of length `len` starting at i, or -1 if the run ends first. */
function endOf(s: Stream, i: number, len: Len) {
  return len.kind === "dist" ? firstAtOrAfter(s.d, i, s.d[i] + len.m) : firstAtOrAfter(s.t, i, s.t[i] + len.s);
}

/** Long blocks (planned or as run) get each km as well as the overall. */
const wantsSplits = (len: Len, st: Split) => isLong(len) || st.distance_m >= 2000 || st.seconds >= 600;

/** Each whole km from i to j, then what's left if it's 200 m or more. */
function kmSplits(s: Stream, i: number, j: number): Split[] {
  const out: Split[] = [];
  let a = i;
  while (a < j) {
    const b = firstAtOrAfter(s.d, a, s.d[a] + 1000);
    if (b < 0 || b >= j) {
      if (s.d[j] - s.d[a] >= 200) out.push(stats(s, a, j));
      break;
    }
    out.push(stats(s, a, b));
    a = b;
  }
  return out;
}

const addLen = (a: Len, b: Len): Len => (a.kind === "dist" && b.kind === "dist" ? { kind: "dist", m: a.m + b.m } : a.kind === "time" && b.kind === "time" ? { kind: "time", s: a.s + b.s } : a);

export function splitRun(parts: PlanPart[], raw: Stream): Part[] {
  const n = raw.t.length;
  if (n < 10 || !parts.length) return [];
  // Strava's time is elapsed time: a watch pause would land in whatever part it falls in. The clock
  // here only moves between samples where the runner is moving (0.5 m/s or more).
  const t = [raw.t[0]];
  for (let k = 1; k < n; k++) {
    const dt = raw.t[k] - raw.t[k - 1];
    t.push(t[k - 1] + (dt > 0 && (raw.d[k] - raw.d[k - 1]) / dt >= 0.5 ? dt : 0));
  }
  const s: Stream = { ...raw, t };
  /** Seconds stood still (or with the watch paused) in the step into sample k. */
  const stopped = (k: number) => raw.t[k] - raw.t[k - 1] - (t[k] - t[k - 1]);
  const out: Part[] = [];
  let cursor = 0;
  let end = n - 1; // reps are looked for before this
  let hardEnd = n - 1; // where the cool-down starts if it's the full planned length

  const warm = parts.find((p) => p.type === "warm");
  const cool = [...parts].reverse().find((p) => p.type === "cool");
  const warmPart = (w: PlanPart, j: number): Part => {
    const st = stats(s, 0, j);
    return { label: `Warm-up · ${lenLabel(w.len)}`, type: "warm", target: w.target, ...st, splits: wantsSplits(w.len, st) ? kmSplits(s, 0, j) : undefined };
  };
  let warmEnd = -1; // where the planned warm-up length is up
  if (warm) {
    const j = endOf(s, 0, warm.len);
    if (j > 0) {
      out.push(warmPart(warm, j));
      cursor = j;
      warmEnd = j;
    }
  }
  // Where the last N km / minutes of the run start (`share` of N: the cool-down actually run is often
  // a little shorter than planned, so reps may run into the last quarter of it).
  const lastStart = (len: Len, share: number) => {
    let i = n - 1;
    if (len.kind === "dist") while (i > cursor && s.d[n - 1] - s.d[i] < len.m * share) i--;
    else while (i > cursor && s.t[n - 1] - s.t[i] < len.s * share) i--;
    return i;
  };
  if (cool) {
    hardEnd = lastStart(cool.len, 1);
    end = lastStart(cool.len, 0.75);
  }

  const work = parts.filter((p): p is Work => p.type === "work");
  // Blocks written one after another with no rest between them ("10k @ 5:15 into 6k @ 4:25", or
  // "4k @ 4:30 / 4k @ 4:20 / 4k @ 4:15") are run as one continuous stretch. Looking for each as the
  // fastest stretch of its length would slide every one of them into the faster block after it, so
  // the whole stretch is found as one, then cut at the planned lengths. Reps are never joined.
  type Unit = { parts: Work[]; len: Len; rest: number };
  const units: Unit[] = [];
  for (const p of work) {
    const u = units[units.length - 1];
    const prev = u?.parts[u.parts.length - 1];
    if (u && prev && !prev.rep && !p.rep && prev.rest === 0 && prev.len.kind === p.len.kind) {
      u.parts.push(p);
      u.len = addLen(u.len, p.len);
      u.rest = p.rest;
    } else units.push({ parts: [p], len: p.len, rest: p.rest });
  }

  /** The parts of a unit from i to j: the one part, or a continuous stretch cut at the planned lengths (the last takes what's left). */
  const emit = (u: Unit, i: number, j: number, short: boolean, whole = false) => {
    const one = (p: Work, a: number, b: number, cutShort: boolean) => {
      const st = stats(s, a, b);
      out.push({
        label: cutShort ? `${p.label} · cut short` : p.label,
        type: "work",
        target: p.target,
        ...st,
        splits: wantsSplits(p.len, st) ? kmSplits(s, a, b) : undefined,
        ...(whole ? {} : { planned: p.len, slowPatch: hasSlowPatch(s, a, b) || undefined }),
      });
    };
    if (u.parts.length === 1) return one(u.parts[0], i, j, short);
    const along = u.len.kind === "dist" ? s.d : s.t;
    let a = i;
    u.parts.forEach((p, k) => {
      if (a >= j) return;
      const want = p.len.kind === "dist" ? p.len.m : p.len.s;
      let b = k === u.parts.length - 1 ? j : firstAtOrAfter(along, a, along[a] + want);
      if (b < 0 || b > j) b = j;
      const got = along[b] - along[a];
      // A sliver left over at the end of a run that stopped early isn't a part.
      if (got < (p.len.kind === "dist" ? 200 : 60) && got < want * 0.85) return;
      one(p, a, b, got < want * 0.85);
      a = b;
    });
  };

  // One block, or one continuous stretch, and nothing around it ("8km at 5:15/km", "10k @ 5:15 into
  // 6k @ 4:25"): the whole run is that.
  if (units.length === 1 && !warm && !cool) {
    emit(units[0], 0, n - 1, false, true);
    return out;
  }

  /**
   * Where a full-length stretch from i ends. If it only just reaches across a stop (5 s or more
   * stood still or with the watch paused, in its last 1%: 30 m / 10 s at most), it ends where the
   * stop starts. Pausing the watch as a block ends shouldn't pull the pause and the jog after it
   * into the block, nor cost the block its full length.
   */
  const fullEnd = (i: number, len: Len) => {
    const j = endOf(s, i, len);
    if (j < 0) return j;
    const along = len.kind === "dist" ? s.d : s.t;
    const want = len.kind === "dist" ? len.m : len.s;
    const tol = Math.min(want * 0.01, len.kind === "dist" ? 30 : 10);
    let k = j; // the first sample within `tol` of the full length
    while (k > i + 1 && along[k - 1] - along[i] >= want - tol) k--;
    let still = 0;
    let from = k;
    for (let q = k + 1; q <= j; q++) {
      const st = stopped(q);
      if (st <= 0) {
        still = 0;
        continue;
      }
      if (still === 0) from = q - 1;
      still += st;
      if (still >= 5) return from;
    }
    return j;
  };

  let first = true;
  let placedAll = true;
  const setPaces = new Map<number, number[]>();
  for (const u of units) {
    const p = u.parts[0];
    const len = u.len;
    // Look for the fastest stretch of this length starting a little after the last one.
    const slack = Math.max(p.rest * 2, 90) + (first ? 180 : 0);
    // Rests are real time (often standing still, which moving time skips), so the search uses the
    // clock as it ran: a stretch running across a rest is then slower than the rep itself.
    const latest = firstAtOrAfter(raw.t, cursor, raw.t[cursor] + slack);
    // The first part often starts a little before the planned warm-up is up (the lap button pressed
    // at 2.37 km of a 2.5k warm-up), so the search starts up to a fifth of the warm-up (500 m / 2 min
    // at most) before its planned end. The warm-up then ends where the part starts.
    let lookFrom = cursor;
    if (first && warm && warmEnd >= 0 && cursor === warmEnd) {
      const wl = warm.len;
      const back = wl.kind === "dist" ? Math.min(wl.m * 0.2, 500) : Math.min(wl.s * 0.2, 120);
      const al = wl.kind === "dist" ? s.d : s.t;
      while (lookFrom > 1 && al[cursor] - al[lookFrom - 1] <= back) lookFrom--;
    }
    let best = -1;
    let bestEnd = -1;
    let bestSpeed = -1;
    // A rep run is never exactly the planned length, and the part before it can end a second into
    // it, so the search looks for 98% of the length, then stretches the find to the full length if
    // the run carries on at that speed.
    const near: Len = len.kind === "dist" ? { kind: "dist", m: len.m * 0.98 } : { kind: "time", s: len.s * 0.98 };
    for (let i = lookFrom; i <= (latest < 0 ? end : Math.min(latest, end)); i++) {
      const j = endOf(s, i, near);
      if (j < 0 || j > end) break;
      const dt = raw.t[j] - raw.t[i];
      const speed = dt > 0 ? (s.d[j] - s.d[i]) / dt : 0;
      // Clearly faster only (0.05%), so of two equal stretches the earlier one wins.
      if (speed > bestSpeed * 1.0005) {
        bestSpeed = speed;
        best = i;
        bestEnd = j;
      }
    }
    if (best >= 0) {
      // The full length: the fastest full-length stretch starting up to ~3% of the length before the
      // find (so it can grow backwards or forwards), if it's nearly as fast (no rest in it).
      const back = len.kind === "dist" ? len.m * 0.03 : len.s * 0.03;
      const along = len.kind === "dist" ? s.d : s.t;
      let from = best;
      while (from > lookFrom && along[best] - along[from - 1] <= back) from--;
      let fullStart = -1;
      let fullStop = -1;
      let fullSpeed = -1;
      for (let i = from; i <= best; i++) {
        let j = fullEnd(i, len);
        // The watch stopped as the last part ended, a few metres before its full length: it ends there.
        if (j < 0 && !cool && along[n - 1] - along[i] >= (len.kind === "dist" ? len.m : len.s) * 0.98) j = n - 1;
        if (j < 0 || j > end) continue;
        const dt = raw.t[j] - raw.t[i];
        const speed = dt > 0 ? (s.d[j] - s.d[i]) / dt : 0;
        if (speed > fullSpeed * 1.0005) {
          fullSpeed = speed;
          fullStart = i;
          fullStop = j;
        }
      }
      if (fullStart >= 0 && fullSpeed >= bestSpeed * 0.97) {
        best = fullStart;
        bestEnd = fullStop;
      }
    }
    if (p.optional) {
      // An extra rep ("4-5 x 600m": the 5th) only counts if a stretch as quick as the set was run:
      // within 5 s/km of the target, or within 3% of the reps before it. Otherwise it wasn't run,
      // and the stretch found belongs to whatever comes next.
      const pace = best >= 0 ? stats(s, best, bestEnd).pace : null;
      const before = setPaces.get(p.set ?? -1) ?? [];
      const allowed = p.target ? p.target.hi + 5 : before.length ? (before.reduce((a, b) => a + b, 0) / before.length) * 1.03 : null;
      if (pace == null || allowed == null || pace > allowed) continue;
    }
    let short = false;
    if (best < 0) {
      // No full-length stretch left. A plan that adds up to the whole run (2k + 6k + 2k on a 10.00 km
      // run) leaves the middle a few metres short once the warm-up and cool-down are taken off, so the
      // rest of the run is the part. A long block is never dropped: what was run of it shows, marked
      // cut short. A short rep that wasn't run (the session ended early) is left off.
      // Up to where a full-length cool-down would start, so the cool-down isn't eaten.
      const stop = Math.max(hardEnd, cursor);
      const left = len.kind === "dist" ? s.d[stop] - s.d[cursor] : s.t[stop] - s.t[cursor];
      const want = len.kind === "dist" ? len.m : len.s;
      const ranEnough = left >= want * 0.85;
      if (stop <= cursor || (!ranEnough && !(isLong(len) && s.d[stop] - s.d[cursor] >= 200))) {
        placedAll = false;
        break;
      }
      short = !ranEnough;
      best = cursor;
      bestEnd = stop;
    }
    // The warm-up ends where the first part starts, if that's before its planned length was up.
    if (first && warm && out[0]?.type === "warm" && best < warmEnd && best > 0) out[0] = warmPart(warm, best);
    const at = out.length;
    emit(u, best, bestEnd, short);
    if (p.rep && p.set != null && out[at]?.pace != null) setPaces.set(p.set, [...(setPaces.get(p.set) ?? []), out[at].pace as number]);
    cursor = bestEnd;
    if (short) {
      placedAll = false;
      break;
    }
    first = false;
  }
  if (cool) {
    // Everything after the last rep (or the last N km if the reps weren't all found).
    // After the last rep's planned rest, if there is one (but never later than a full cool-down's start).
    const rest = work[work.length - 1]?.rest ?? 0;
    const afterRest = rest ? Math.min(Math.max(firstAtOrAfter(raw.t, cursor, raw.t[cursor] + rest), cursor), hardEnd) : cursor;
    const i = placedAll ? Math.max(afterRest, cursor) : Math.max(hardEnd, cursor);
    if (i < n - 1 && s.d[n - 1] - s.d[i] > 50) {
      const st = stats(s, i, n - 1);
      out.push({ label: `Cool-down · ${lenLabel(cool.len)}`, type: "cool", target: cool.target, ...st, splits: wantsSplits(cool.len, st) ? kmSplits(s, i, n - 1) : undefined });
    }
  }
  return out;
}
