import Link from "@/components/AppLink";
import CompareChart, { type Line } from "./CompareChart";
import { activitiesBetween } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { bodySeries, trendOn } from "@/lib/body";
import { performance } from "@/lib/performance";
import { whoopDays } from "@/lib/whoop";

const RANGES = [
  { id: "1m", label: "1M", days: 30 },
  { id: "3m", label: "3M", days: 91 },
  { id: "6m", label: "6M", days: 182 },
  { id: "1y", label: "1Y", days: 365 },
] as const;

/** Average of the last 7 days that have a value (needs 3), so daily numbers don't make the line jumpy. */
function rolling7(days: string[], value: (d: string) => number | null, sum = false) {
  return days.map((_, i) => {
    const w = days.slice(Math.max(0, i - 6), i + 1).map(value);
    if (sum) return i >= 6 ? w.reduce<number>((t, v) => t + (v ?? 0), 0) : null;
    const v = w.filter((x): x is number => x != null);
    return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : null;
  });
}

/** Every trend as a daily line over the same dates, for the Compare view. */
export default async function CompareView({ range: r }: { range?: string }) {
  const range = RANGES.find((x) => x.id === r) ?? RANGES[2];
  const to = today();
  const from = addDays(to, -(range.days - 1));
  const lead = addDays(from, -6); // a week before, so the 7-day lines start on day one
  const [perf, body, whoop, acts] = await Promise.all([
    performance(from).catch((e) => (console.error("[performance]", e), null)),
    bodySeries().catch(() => []),
    whoopDays(lead, to).catch(() => []),
    activitiesBetween(lead, to),
  ]);

  const all: string[] = [];
  for (let d = lead; d <= to; d = addDays(d, 1)) all.push(d);
  const days = all.slice(6);
  const cut = <T,>(xs: T[]) => xs.slice(6);
  const w = (d: string) => whoop.find((x) => x.day === d);
  const runKm = (d: string) => acts.filter((a) => a.day === d && a.source === "strava" && a.kind === "run").reduce((t, a) => t + a.distance_m / 1000, 0);
  const perfOn = (d: string) => perf?.series.find((p) => p.day === d);
  const bodyOn = (d: string) => (body.length && d >= body[0].day ? trendOn(body, d) : null);

  const lines: Line[] = [
    { id: "strength", name: "Strength", unit: "%", color: "#38bdf8", span: 6, values: days.map((d) => perfOn(d)?.strength ?? null) },
    { id: "running", name: "Running fitness", unit: "%", color: "#fb923c", span: 6, values: days.map((d) => perfOn(d)?.running ?? null) },
    { id: "km", name: "Km (7 days)", unit: " km", color: "#f472b6", span: 15, values: cut(rolling7(all, runKm, true)) },
    { id: "weight", name: "Weight", unit: " kg", color: "#a3e635", span: 2, values: days.map((d) => bodyOn(d)?.trend ?? null) },
    { id: "fat", name: "Body fat", unit: "%", color: "#facc15", span: 2, values: days.map((d) => bodyOn(d)?.fatTrend ?? null) },
    { id: "recovery", name: "Recovery", unit: "%", color: "#34d399", span: 30, values: cut(rolling7(all, (d) => w(d)?.recovery ?? null)) },
    { id: "strain", name: "Strain", unit: "", color: "#818cf8", span: 5, values: cut(rolling7(all, (d) => w(d)?.strain ?? null)) },
    { id: "calories", name: "Calories", unit: " kcal", color: "#fb923c", span: 600, values: cut(rolling7(all, (d) => w(d)?.kcal ?? null)) },
    { id: "sleep", name: "Sleep", unit: " h", color: "#c084fc", span: 1.5, values: cut(rolling7(all, (d) => (w(d)?.sleep_s != null ? w(d)!.sleep_s! / 3600 : null))) },
  ];

  return (
    <>
      <div className="mb-3 flex gap-1 rounded-xl bg-white/5 p-1">
        {RANGES.map((x) => (
          <Link
            key={x.id}
            href={x.id === "6m" ? "/trends?m=compare" : `/trends?m=compare&range=${x.id}`}
            replace
            className={`flex-1 rounded-lg py-1.5 text-center text-sm font-medium ${x.id === range.id ? "bg-white/10 text-white" : "text-zinc-400"}`}
          >
            {x.label}
          </Link>
        ))}
      </div>
      <CompareChart days={days} lines={lines} />
    </>
  );
}
