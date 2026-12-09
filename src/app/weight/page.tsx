import Link from "next/link";
import Shell from "@/components/Shell";
import TrendChart from "@/components/weight/TrendChart";
import PerformanceChart, { PerfKey } from "@/components/weight/PerformanceChart";
import { performance } from "@/lib/performance";
import { addDays, label, today } from "@/lib/dates";
import { athleteDataReady } from "@/lib/athletedata";
import { bodySeries, r1, syncBody, trendOn, type TrendPoint } from "@/lib/body";

export const metadata = { title: "Weight" };

const RANGES = [
  { id: "3m", label: "3M", days: 91 },
  { id: "6m", label: "6M", days: 182 },
  { id: "1y", label: "1Y", days: 365 },
  { id: "all", label: "All", days: 0 },
] as const;

const lean = (p: TrendPoint) => (p.fatTrend != null ? p.trend * (1 - p.fatTrend / 100) : null);
const fatKg = (p: TrendPoint) => (p.fatTrend != null ? (p.trend * p.fatTrend) / 100 : null);
const signed = (n: number, unit: string) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(r1(n)).toFixed(1)}${unit}`;

export default async function Weight({ searchParams }: PageProps<"/weight">) {
  const { range: r } = await searchParams;
  const range = RANGES.find((x) => x.id === r) ?? RANGES[1];
  try {
    await syncBody();
  } catch (e) {
    console.error("[body sync]", e);
  }
  const all = await bodySeries();

  if (!all.length)
    return (
      <Shell help="weight" title="Weight" subtitle="From your Garmin scale">
        <div className="card py-10 text-center text-zinc-400">
          {athleteDataReady() ? "No weigh-ins found yet. Step on your Garmin scale and they'll show up here." : "Garmin (AthleteData) isn't connected yet."}
        </div>
      </Shell>
    );

  const from = range.days ? addDays(today(), -range.days) : all[0].day;
  const shown = all.filter((p) => p.day >= from);
  const last = all[all.length - 1];
  const start = trendOn(all, from) ?? all[0];
  // Both charts share these dates so they line up; they start at the first weigh-in in view.
  const domain: [string, string] = [shown[0]?.day ?? from, today()];
  const perf = (await performance(domain[0]).catch((e) => (console.error("[performance]", e), null)))?.series ?? [];
  const perfLast = perf.findLast((p) => p.strength != null || p.running != null);
  const changes = [28, 84].map((d) => ({ d, p: trendOn(all, addDays(today(), -d)) })).filter((c) => c.p && c.p !== last);

  return (
    <Shell help="weight" title="Weight" subtitle="From your Garmin scale">
      <div className="mb-3 flex gap-1 rounded-xl bg-white/5 p-1">
        {RANGES.map((x) => (
          <Link
            key={x.id}
            href={x.id === "6m" ? "/weight" : `/weight?range=${x.id}`}
            className={`flex-1 rounded-lg py-1.5 text-center text-sm font-medium ${x.id === range.id ? "bg-white/10 text-white" : "text-zinc-400"}`}
          >
            {x.label}
          </Link>
        ))}
      </div>

      <section className="mb-3 grid grid-cols-3 gap-2 text-center">
        <Fig label="Weight" value={`${r1(last.trend).toFixed(1)}`} unit="kg" sub={`Scale ${r1(last.weight).toFixed(1)}`} />
        <Fig label="Body fat" value={last.fatTrend != null ? r1(last.fatTrend).toFixed(1) : "–"} unit="%" sub={last.fat != null ? `Scale ${r1(last.fat).toFixed(1)}` : ""} />
        <Fig label="Lean mass" value={lean(last) != null ? r1(lean(last)!).toFixed(1) : "–"} unit="kg" sub="Weight − fat" />
      </section>

      {!!changes.length && (
        <section className="card mb-3">
          <div className="grid grid-cols-4 gap-y-1.5 text-sm tabular-nums">
            <span />
            <span className="text-right text-[10px] uppercase tracking-wider text-zinc-500">Weight</span>
            <span className="text-right text-[10px] uppercase tracking-wider text-zinc-500">Fat</span>
            <span className="text-right text-[10px] uppercase tracking-wider text-zinc-500">Lean</span>
            {changes.map(({ d, p }) => (
              <Row key={d} name={d === 28 ? "4 weeks" : "12 weeks"} cells={[last.trend - p!.trend, diff(fatKg(last), fatKg(p!)), diff(lean(last), lean(p!))]} />
            ))}
          </div>
        </section>
      )}

      <section className="card mb-3">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="label">Weight</h2>
          <span className="text-xs text-zinc-500">{signed(last.trend - start.trend, " kg")} in this view</span>
        </div>
        <TrendChart points={shown.map((p) => ({ day: p.day, v: p.weight, trend: p.trend }))} unit=" kg" domain={domain} />
      </section>

      <section className="card mb-3">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="label">Performance</h2>
          <span className="text-xs text-zinc-500">change in this view</span>
        </div>
        <PerfKey last={perfLast} />
        <div className="mt-3">
          <PerformanceChart points={perf} domain={domain} />
        </div>
        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          Strength: running average of your sessions on your Block planner lifts. Running: pace for your heart rate, easy runs left out. After 2 weeks without training a line fades and turns dashed.
        </p>
      </section>

      <section className="card mb-3">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="label">Body fat</h2>
          {start.fatTrend != null && last.fatTrend != null && <span className="text-xs text-zinc-500">{signed(last.fatTrend - start.fatTrend, "%")} in this view</span>}
        </div>
        <TrendChart points={shown.map((p) => ({ day: p.day, v: p.fat, trend: p.fatTrend }))} unit="%" domain={domain} />
      </section>

      <p className="mb-4 px-1 text-xs text-zinc-500">
        Dots are scale readings, the green line is the trend (it smooths out day-to-day water and food swings). Scale body fat is an estimate: watch the trend, not single days.
      </p>

      <section className="card">
        <h2 className="label mb-1">Weigh-ins</h2>
        <ul className="divide-y divide-white/5">
          {[...shown].reverse().slice(0, 30).map((p) => (
            <li key={p.day} className="flex items-baseline justify-between py-2 text-sm">
              <span className="text-zinc-400">{label(p.day, { weekday: "short", day: "numeric", month: "short" })}</span>
              <span className="tabular-nums">
                <span className="font-medium">{p.weight.toFixed(1)} kg</span>
                {p.fat != null && <span className="text-zinc-400"> · {p.fat.toFixed(1)}%</span>}
                {p.muscle != null && <span className="text-zinc-500"> · muscle {p.muscle.toFixed(1)}</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  );
}

const diff = (a: number | null, b: number | null) => (a != null && b != null ? a - b : null);

function Row({ name, cells }: { name: string; cells: (number | null)[] }) {
  return (
    <>
      <span className="text-zinc-400">{name}</span>
      {cells.map((c, i) => (
        <span key={i} className="text-right">
          {c == null ? "–" : signed(c, " kg")}
        </span>
      ))}
    </>
  );
}

function Fig({ label, value, unit, sub }: { label: string; value: string; unit: string; sub?: string }) {
  return (
    <div className="card px-2 py-3">
      <p className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</p>
      <p className="text-xl font-bold tabular-nums">
        {value}
        <span className="text-sm font-medium text-zinc-400">{unit === "%" ? "%" : ` ${unit}`}</span>
      </p>
      {sub && <p className="text-[11px] text-zinc-500">{sub}</p>}
    </div>
  );
}
