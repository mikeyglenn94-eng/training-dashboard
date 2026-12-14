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
  | { type: "work"; len: Len; target: Range; rest: number; label: string };

export type Part = {
  label: string;
  type: "warm" | "work" | "cool";
  distance_m: number;
  seconds: number;
  pace: number | null; // seconds per km
  hr: number | null;
  target: Range;
};

const num = (s: string) => Number(s.replace(",", "."));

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

/** Seconds of rest written on a line: "(90 sec off)", "60s rest between reps", "75-90 sec off" (the larger). */
function restOf(line: string): number {
  const m = /(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*(s|secs?|seconds?|mins?|minutes?)\s*(?:of\s+)?(off|rest|recovery|jog|walk)/i.exec(line);
  if (!m) return 0;
  const v = num(m[2] ?? m[1]);
  return /^m/i.test(m[3]) ? v * 60 : v;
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
    const isRestLine = /\b(rest|off|recovery)\b/i.test(line) && !reps && !/warm|cool/i.test(line) && !paceRange(line);
    if (isRestLine) {
      const r = restOf(line) || (lenOf(line)?.kind === "time" ? (lenOf(line) as { s: number }).s : 0);
      const last = out[out.length - 1];
      if (last?.type === "work") last.rest += r;
      continue;
    }
    if (/warm[\s-]*up/i.test(line) || /cool[\s-]*down|warm[\s-]*down/i.test(line)) {
      const len = lenOf(line);
      if (len) out.push({ type: /cool|down/i.test(line) ? "cool" : "warm", len, target: paceRange(line) });
      continue;
    }
    if (reps) {
      const len = lenOf(reps[2]);
      if (!len) continue;
      const n = Math.min(Number(reps[1]), 30);
      for (let i = 1; i <= n; i++) out.push({ type: "work", len, target: paceRange(line), rest: restOf(line), label: `Rep ${i} of ${n} · ${lenLabel(len)}` });
      continue;
    }
    const len = lenOf(line);
    if (len) out.push({ type: "work", len, target: paceRange(line), rest: restOf(line), label: lenLabel(len) });
  }
  return out;
}

/** Worth breaking down: anything with reps, or a warm-up/cool-down around the main part. */
export function isStructured(parts: PlanPart[]) {
  return parts.length >= 2 && parts.some((p) => p.type !== "work" || parts.filter((q) => q.type === "work").length > 1);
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

export function splitRun(parts: PlanPart[], s: Stream): Part[] {
  const n = s.t.length;
  if (n < 10 || !parts.length) return [];
  const out: Part[] = [];
  let cursor = 0;
  let end = n - 1;

  const warm = parts.find((p) => p.type === "warm");
  const cool = [...parts].reverse().find((p) => p.type === "cool");
  let coolPart: Part | null = null;
  if (warm) {
    const j = endOf(s, 0, warm.len);
    if (j > 0) {
      out.push({ label: `Warm-up · ${lenLabel(warm.len)}`, type: "warm", target: warm.target, ...stats(s, 0, j) });
      cursor = j;
    }
  }
  if (cool) {
    // Last N km / minutes of the run.
    let i = n - 1;
    if (cool.len.kind === "dist") while (i > cursor && s.d[n - 1] - s.d[i] < cool.len.m) i--;
    else while (i > cursor && s.t[n - 1] - s.t[i] < cool.len.s) i--;
    if (i > cursor) {
      coolPart = { label: `Cool-down · ${lenLabel(cool.len)}`, type: "cool", target: cool.target, ...stats(s, i, n - 1) };
      end = i;
    }
  }

  let first = true;
  for (const p of parts) {
    if (p.type !== "work") continue;
    // Look for the fastest stretch of this length starting a little after the last one.
    const slack = Math.max(p.rest * 2, 90) + (first ? 180 : 0);
    const lastStart = firstAtOrAfter(s.t, cursor, s.t[cursor] + slack);
    let best = -1;
    let bestEnd = -1;
    let bestSpeed = -1;
    for (let i = cursor; i <= (lastStart < 0 ? end : Math.min(lastStart, end)); i++) {
      const j = endOf(s, i, p.len);
      if (j < 0 || j > end) break;
      const dt = s.t[j] - s.t[i];
      const speed = dt > 0 ? (s.d[j] - s.d[i]) / dt : 0;
      if (speed > bestSpeed) {
        bestSpeed = speed;
        best = i;
        bestEnd = j;
      }
    }
    if (best < 0) break; // the run ended before this part: show what was done
    out.push({ label: p.label, type: "work", target: p.target, ...stats(s, best, bestEnd) });
    cursor = bestEnd;
    first = false;
  }
  if (coolPart) out.push(coolPart);
  return out;
}
