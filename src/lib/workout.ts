/**
 * A run broken down the way the plan is written (warm-up, each working rep, cool-down) instead of
 * the watch's 1 km laps. Pure: the plan text in, the run's second-by-second stream in, parts out.
 *
 * How the run is split:
 * - warm-up: the first N km (or minutes) of the run
 * - cool-down: the last N km (or minutes)
 * - each working part, in order: the fastest stretch of that length (5 min, 400 m, 6 km...) found
 *   soon after the previous one, so standing still or jogging between reps never counts
 */

export type Stream = { t: number[]; d: number[]; hr: (number | null)[] };

type Len = { kind: "dist"; m: number } | { kind: "time"; s: number };
type Range = { lo: number; hi: number } | null;

export type PlanPart =
  | { type: "warm" | "cool"; len: Len; target: Range }
  | { type: "work"; len: Len; target: Range; rest: number; label: string; rep?: boolean };

export type Split = { distance_m: number; seconds: number; pace: number | null; hr: number | null };

export type Part = Split & {
  label: string;
  type: "warm" | "work" | "cool";
  target: Range;
  /** Each km of any part 2 km / 10 min or longer (warm-up and cool-down too), the last one partial. */
  splits?: Split[];
  /** A slow or stopped stretch of 20 s or more inside a working part: it may have swallowed a rest. */
  slowPatch?: boolean;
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

function paceRange(line: string): Range {
  const m = /(\d{1,2}):(\d{2})\s*(?:[-–]\s*(\d{1,2}):(\d{2}))?\s*(?:min)?\s*(?:\/|per\s*)\s*km/i.exec(line);
  if (!m) return null;
  const a = Number(m[1]) * 60 + Number(m[2]);
  const b = m[3] ? Number(m[3]) * 60 + Number(m[4]) : a;
  return { lo: Math.min(a, b), hi: Math.max(a, b) };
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
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    // Notes like "(approx. 10k total volume)" aren't part of the workout.
    if (!line || /^\(.*\)$/.test(line) || /\b(approx|total|volume|in total)\b/i.test(line)) continue;
    const reps = /(\d{1,2})\s*[x×]\s*(\d+(?:[.,]\d+)?\s*(?:km|k|m|mins?|minutes?|secs?|seconds?|s)\b)/i.exec(line);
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
      const len = lenOf(reps[2]);
      if (!len) continue;
      const n = Math.min(Number(reps[1]), 30);
      for (let i = 1; i <= n; i++) out.push({ type: "work", len, target: paceRange(line), rest: restOf(line), label: `Rep ${i} of ${n} · ${lenLabel(len)}`, rep: true });
      continue;
    }
    const len = lenOf(line);
    if (len) out.push({ type: "work", len, target: paceRange(line), rest: restOf(line), label: lenLabel(len) });
  }
  // Sessions with reps always start with a warm-up and end with a cool-down. When they aren't named
  // ("2k easy" / "2k"), a plain first or last line with no target pace is taken as one.
  const work = out.filter((p) => p.type === "work");
  if (work.some((p) => p.rep) && work.length >= 2) {
    const plain = (p: PlanPart | undefined) => p?.type === "work" && !p.rep && !p.target;
    if (!out.some((p) => p.type === "warm") && plain(out[0])) out[0] = { type: "warm", len: out[0].len, target: null };
    const last = out.length - 1;
    if (!out.some((p) => p.type === "cool") && last > 0 && plain(out[last])) out[last] = { type: "cool", len: out[last].len, target: null };
  }
  return out;
}

/**
 * Things that suggest the breakdown is off, in plain words, shown under it on the run page so a
 * wrong split is never shown as if it were right.
 */
export function checkBreakdown(plan: PlanPart[], parts: Part[]): string[] {
  const out: string[] = [];
  const planWork = plan.filter((p) => p.type === "work");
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
  const out: Part[] = [];
  let cursor = 0;
  let end = n - 1; // reps are looked for before this
  let hardEnd = n - 1; // where the cool-down starts if it's the full planned length

  const warm = parts.find((p) => p.type === "warm");
  const cool = [...parts].reverse().find((p) => p.type === "cool");
  if (warm) {
    const j = endOf(s, 0, warm.len);
    if (j > 0) {
      const st = stats(s, 0, j);
      out.push({ label: `Warm-up · ${lenLabel(warm.len)}`, type: "warm", target: warm.target, ...st, splits: wantsSplits(warm.len, st) ? kmSplits(s, 0, j) : undefined });
      cursor = j;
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

  const work = parts.filter((p) => p.type === "work");
  // One block and nothing around it ("8km at 5:15/km"): the whole run is that block.
  if (work.length === 1 && !warm && !cool) {
    const st = stats(s, 0, n - 1);
    return [{ label: work[0].label, type: "work", target: work[0].target, ...st, splits: wantsSplits(work[0].len, st) ? kmSplits(s, 0, n - 1) : undefined }];
  }

  let first = true;
  for (const p of parts) {
    if (p.type !== "work") continue;
    // Look for the fastest stretch of this length starting a little after the last one.
    const slack = Math.max(p.rest * 2, 90) + (first ? 180 : 0);
    // Rests are real time (often standing still, which moving time skips), so the search uses the
    // clock as it ran: a stretch running across a rest is then slower than the rep itself.
    const latest = firstAtOrAfter(raw.t, cursor, raw.t[cursor] + slack);
    let best = -1;
    let bestEnd = -1;
    let bestSpeed = -1;
    // A rep run is never exactly the planned length, and the part before it can end a second into
    // it, so the search looks for 98% of the length, then stretches the find to the full length if
    // the run carries on at that speed.
    const near: Len = p.len.kind === "dist" ? { kind: "dist", m: p.len.m * 0.98 } : { kind: "time", s: p.len.s * 0.98 };
    for (let i = cursor; i <= (latest < 0 ? end : Math.min(latest, end)); i++) {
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
      const back = p.len.kind === "dist" ? p.len.m * 0.03 : p.len.s * 0.03;
      const along = p.len.kind === "dist" ? s.d : s.t;
      let from = best;
      while (from > cursor && along[best] - along[from - 1] <= back) from--;
      let fullStart = -1;
      let fullEnd = -1;
      let fullSpeed = -1;
      for (let i = from; i <= best; i++) {
        const j = endOf(s, i, p.len);
        if (j < 0 || j > end) continue;
        const dt = raw.t[j] - raw.t[i];
        const speed = dt > 0 ? (s.d[j] - s.d[i]) / dt : 0;
        if (speed > fullSpeed * 1.0005) {
          fullSpeed = speed;
          fullStart = i;
          fullEnd = j;
        }
      }
      if (fullStart >= 0 && fullSpeed >= bestSpeed * 0.97) {
        best = fullStart;
        bestEnd = fullEnd;
      }
    }
    let short = false;
    if (best < 0) {
      // No full-length stretch left. A plan that adds up to the whole run (2k + 6k + 2k on a 10.00 km
      // run) leaves the middle a few metres short once the warm-up and cool-down are taken off, so the
      // rest of the run is the part. A long block is never dropped: what was run of it shows, marked
      // cut short. A short rep that wasn't run (the session ended early) is left off.
      // Up to where a full-length cool-down would start, so the cool-down isn't eaten.
      const stop = Math.max(hardEnd, cursor);
      const left = p.len.kind === "dist" ? s.d[stop] - s.d[cursor] : s.t[stop] - s.t[cursor];
      const want = p.len.kind === "dist" ? p.len.m : p.len.s;
      const ranEnough = left >= want * 0.85;
      if (stop <= cursor || (!ranEnough && !(isLong(p.len) && s.d[stop] - s.d[cursor] >= 200))) break;
      short = !ranEnough;
      best = cursor;
      bestEnd = stop;
    }
    const st = stats(s, best, bestEnd);
    out.push({ label: short ? `${p.label} · cut short` : p.label, type: "work", target: p.target, ...st, splits: wantsSplits(p.len, st) ? kmSplits(s, best, bestEnd) : undefined, slowPatch: hasSlowPatch(s, best, bestEnd) || undefined });
    cursor = bestEnd;
    if (short) break;
    first = false;
  }
  if (cool) {
    // Everything after the last rep (or the last N km if the reps weren't all found).
    const placed = out.filter((x) => x.type === "work").length === work.length;
    // After the last rep's planned rest, if there is one (but never later than a full cool-down's start).
    const rest = work[work.length - 1]?.rest ?? 0;
    const afterRest = rest ? Math.min(Math.max(firstAtOrAfter(raw.t, cursor, raw.t[cursor] + rest), cursor), hardEnd) : cursor;
    const i = placed ? Math.max(afterRest, cursor) : Math.max(hardEnd, cursor);
    if (i < n - 1 && s.d[n - 1] - s.d[i] > 50) {
      const st = stats(s, i, n - 1);
      out.push({ label: `Cool-down · ${lenLabel(cool.len)}`, type: "cool", target: cool.target, ...st, splits: wantsSplits(cool.len, st) ? kmSplits(s, i, n - 1) : undefined });
    }
  }
  return out;
}
