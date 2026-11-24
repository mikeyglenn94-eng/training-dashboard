export const TZ = process.env.APP_TZ || "Europe/London";

/** Today's date as YYYY-MM-DD in the app's time zone. */
export function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

function parse(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fmt(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = parse(day);
  d.setUTCDate(d.getUTCDate() + n);
  return fmt(d);
}

/** Monday of the week containing `day`. */
export function weekStart(day: string): string {
  const dow = (parse(day).getUTCDay() + 6) % 7;
  return addDays(day, -dow);
}

export function isDay(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parse(s).getTime());
}

export function label(day: string, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" }).format(parse(day));
}

export function duration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** Whole days from a to b (b - a). */
export function diffDays(a: string, b: string): number {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
}

export function monthStart(day: string): string {
  return day.slice(0, 8) + "01";
}

export function addMonths(day: string, n: number): string {
  const d = parse(monthStart(day));
  d.setUTCMonth(d.getUTCMonth() + n);
  return fmt(d);
}
