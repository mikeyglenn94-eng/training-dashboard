/**
 * The Trends tab: which views exist, and the maths for the WHOOP trend views (recovery, strain,
 * sleep): a period (week, month or 6 months, stepped back with ‹ ›), its average against the period
 * before, averages per week/month for the chart, and a breakdown of days by band.
 */
import { addDays, diffDays, today } from "./dates";

export const METRICS = [
  { id: "overview", label: "Goals & review" },
  { id: "compare", label: "Compare" },
  { id: "running", label: "Running" },
  { id: "strength", label: "Strength" },
  { id: "weight", label: "Weight" },
  { id: "recovery", label: "Recovery" },
  { id: "hrv", label: "HRV" },
  { id: "rhr", label: "Resting heart rate" },
  { id: "strain", label: "Strain" },
  { id: "sleep", label: "Sleep" },
  { id: "calories", label: "Calories" },
] as const;
export type MetricId = (typeof METRICS)[number]["id"];
export type WhoopMetric = "recovery" | "hrv" | "rhr" | "strain" | "sleep" | "calories";
export const isWhoopMetric = (m: string): m is WhoopMetric => ["recovery", "hrv", "rhr", "strain", "sleep", "calories"].includes(m);

export const PERIODS = [
  { id: "w", label: "W", days: 7, word: "week" },
  { id: "m", label: "M", days: 30, word: "month" },
  { id: "6m", label: "6M", days: 180, word: "6 months" },
] as const;
export type Period = (typeof PERIODS)[number];

/** `back` periods ago: the start and end days (end is today when back = 0). */
export function periodDates(period: Period, back: number, now = today()) {
  const end = addDays(now, -back * period.days);
  return { start: addDays(end, -(period.days - 1)), end };
}

export type Band = { name: string; test: (v: number) => boolean; color: string };

export const WHOOP_METRICS: Record<
  WhoopMetric,
  { title: string; min?: number; max: number; ticks: number[]; fmt: (v: number) => string; delta: (v: number) => string; bands: Band[]; skipToday: boolean; color: string }
> = {
  recovery: {
    title: "Recovery",
    max: 100,
    ticks: [0, 33, 67, 100],
    fmt: (v) => `${Math.round(v)}%`,
    delta: (v) => `${Math.abs(Math.round(v))}%`,
    color: "#a3e635",
    skipToday: false,
    bands: [
      { name: "Green (67–100%)", test: (v) => v >= 67, color: "#a3e635" },
      { name: "Yellow (34–66%)", test: (v) => v >= 34 && v < 67, color: "#fbbf24" },
      { name: "Red (0–33%)", test: (v) => v < 34, color: "#fb7185" },
    ],
  },
  hrv: {
    title: "HRV",
    max: 150,
    ticks: [0, 50, 100, 150],
    fmt: (v) => `${Math.round(v)} ms`,
    delta: (v) => `${Math.abs(Math.round(v))} ms`,
    color: "#2dd4bf",
    skipToday: false,
    bands: [],
  },
  rhr: {
    title: "Resting heart rate",
    min: 30,
    max: 80,
    ticks: [30, 40, 50, 60, 70, 80],
    fmt: (v) => `${Math.round(v)} bpm`,
    delta: (v) => `${Math.abs(Math.round(v))} bpm`,
    color: "#f472b6",
    skipToday: false,
    bands: [],
  },
  strain: {
    title: "Day strain",
    max: 21,
    ticks: [0, 5, 10, 15, 21],
    fmt: (v) => v.toFixed(1),
    delta: (v) => Math.abs(v).toFixed(1),
    color: "#38bdf8",
    // Today's strain is still going up, so it would drag the average down.
    skipToday: true,
    bands: [
      { name: "All out (18+)", test: (v) => v > 18, color: "#0ea5e9" },
      { name: "Strenuous (14.1–18)", test: (v) => v > 14 && v <= 18, color: "#38bdf8" },
      { name: "Moderate (10.1–14)", test: (v) => v > 10 && v <= 14, color: "#7dd3fc" },
      { name: "Light (under 10)", test: (v) => v <= 10, color: "#bae6fd" },
    ],
  },
  sleep: {
    title: "Hours of sleep",
    max: 10,
    ticks: [0, 4, 6, 8, 10],
    fmt: (v) => `${Math.floor(v)}h ${String(Math.round((v % 1) * 60)).padStart(2, "0")}m`,
    delta: (v) => {
      const mins = Math.round(Math.abs(v) * 60);
      return mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
    },
    color: "#a78bfa",
    skipToday: false,
    bands: [
      { name: "8 hours or more", test: (v) => v >= 8, color: "#8b5cf6" },
      { name: "7 to 8 hours", test: (v) => v >= 7 && v < 8, color: "#a78bfa" },
      { name: "6 to 7 hours", test: (v) => v >= 6 && v < 7, color: "#c4b5fd" },
      { name: "Under 6 hours", test: (v) => v < 6, color: "#ddd6fe" },
    ],
  },
  calories: {
    title: "Calories burned",
    max: 5000,
    ticks: [0, 1000, 2000, 3000, 4000, 5000],
    fmt: (v) => Math.round(v).toLocaleString("en-GB"),
    delta: (v) => Math.abs(Math.round(v)).toLocaleString("en-GB"),
    color: "#fb923c",
    // Today's total is still going up.
    skipToday: true,
    bands: [
      { name: "4,000 or more", test: (v) => v >= 4000, color: "#ea580c" },
      { name: "3,000 to 4,000", test: (v) => v >= 3000 && v < 4000, color: "#fb923c" },
      { name: "2,500 to 3,000", test: (v) => v >= 2500 && v < 3000, color: "#fdba74" },
      { name: "Under 2,500", test: (v) => v < 2500, color: "#fed7aa" },
    ],
  },
};

export type DayValue = { day: string; v: number | null };

export function average(points: DayValue[], skip?: string) {
  const v = points.filter((p) => p.v != null && p.day !== skip).map((p) => p.v!);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** Averages per bucket for the chart: the whole week, each Mon–Sun week of a month, each calendar month of 6 months. */
export function buckets(points: DayValue[], period: Period, skip?: string) {
  const out: { from: number; to: number; avg: number | null }[] = [];
  let i = 0;
  while (i < points.length) {
    let j = i + 1;
    // Weeks run Monday to Sunday (1 Jan 2024 was a Monday).
    const key = (d: string) => (period.id === "w" ? "" : period.id === "m" ? String(Math.floor(diffDays("2024-01-01", d) / 7)) : d.slice(0, 7));
    while (j < points.length && key(points[j].day) === key(points[i].day)) j++;
    out.push({ from: i, to: j - 1, avg: average(points.slice(i, j), skip) });
    i = j;
  }
  return out;
}

export function breakdown(points: DayValue[], bands: Band[]) {
  const vals = points.filter((p) => p.v != null).map((p) => p.v!);
  return bands.map((b) => ({ ...b, count: vals.filter(b.test).length }));
}

/** Clock time from minutes after midnight, e.g. 1410 → "23:30". */
export const clockOf = (m: number) => {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};

/** Average of clock times around midnight (bedtimes): 23:30 and 00:30 average to 00:00, not 12:00. */
export function averageClock(mins: (number | null)[]) {
  const v = mins.filter((m): m is number => m != null).map((m) => (m < 720 ? m + 1440 : m));
  return v.length ? (v.reduce((a, b) => a + b, 0) / v.length) % 1440 : null;
}
