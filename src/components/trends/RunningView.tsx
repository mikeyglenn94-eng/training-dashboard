import PerformanceChart, { PerfKey } from "@/components/weight/PerformanceChart";
import { activitiesBetween } from "@/lib/data";
import { addDays, label, today, weekStart } from "@/lib/dates";
import { clock, raceEstimates } from "@/lib/insights";
import { performance } from "@/lib/performance";

/** Running trend: race estimates, km per week for 6 months, and running fitness (pace for heart rate). */
export default async function RunningView() {
  const now = today();
  const from = addDays(now, -182);
  const [acts, perfRes] = await Promise.all([
    activitiesBetween(addDays(weekStart(now), -25 * 7), now),
    performance(from).catch((e) => (console.error("[performance]", e), null)),
  ]);
  const estimates = raceEstimates(acts, addDays(now, -56));
  const perf = perfRes?.series ?? [];
  const perfLast = perf.findLast((p) => p.running != null);
  const weeks = Array.from({ length: 26 }, (_, i) => {
    const s = addDays(weekStart(now), (i - 25) * 7);
    const e = addDays(s, 6);
    const m = acts.filter((a) => a.day >= s && a.day <= e && a.source === "strava" && a.kind === "run").reduce((t, a) => t + a.distance_m, 0);
    return { s, km: m / 1000 };
  });
  const maxKm = Math.max(...weeks.map((w) => w.km), 1);
  const last8 = weeks.slice(-9, -1);
  const avg8 = last8.reduce((t, w) => t + w.km, 0) / last8.length;

  return (
    <>
      <section className="card mb-3">
        <h2 className="label mb-3">Race estimates</h2>
        {estimates.length ? (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              {estimates.map((e) => (
                <div key={e.name} className="rounded-xl bg-white/5 px-1 py-2.5">
                  <p className="text-xs font-medium text-zinc-400">{e.name === "Half" ? "Half mara" : e.name}</p>
                  <p className="text-xl font-bold tabular-nums">{clock(e.seconds)}</p>
                </div>
              ))}
            </div>
            <p className="mt-2.5 text-xs text-zinc-500">
              From your {estimates[0].from.km} km run on {label(estimates[0].from.day, { weekday: "short", day: "numeric", month: "short" })} ({estimates[0].from.pace}). Based on training runs from the last 8 weeks, so probably a little slow; a hard effort or race will sharpen it.
            </p>
          </>
        ) : (
          <p className="text-sm text-zinc-400">Run 3 km or more (synced from Strava) to see estimates.</p>
        )}
      </section>


      <section className="card mb-3">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="label">Km per week, 6 months</h2>
          <span className="text-xs text-zinc-500">avg {avg8.toFixed(1)} km (last 8 weeks)</span>
        </div>
        <div className="flex h-32 items-end gap-[3px]">
          {weeks.map((w, i) => (
            <div key={w.s} className="flex h-full flex-1 flex-col justify-end">
              <div className={`w-full rounded-sm ${i === weeks.length - 1 ? "bg-lime-400" : "bg-zinc-600"}`} style={{ height: `${Math.max((w.km / maxKm) * 100, 2)}%` }} title={`${w.s}: ${w.km.toFixed(1)} km`} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-zinc-500">
          <span>{label(weeks[0].s, { day: "numeric", month: "short" })}</span>
          <span>This week {weeks[weeks.length - 1].km.toFixed(1)} km</span>
        </div>
      </section>

      <section className="card mb-3">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="label">Running fitness, last 6 months</h2>
          <span className="text-xs text-zinc-500">change</span>
        </div>
        <PerfKey last={perfLast} only="running" />
        <div className="mt-3">
          <PerformanceChart points={perf} domain={[from, now]} only="running" />
        </div>
        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          How fast you run for your heart rate, averaged over your runs. Easy and recovery runs are left out. After 2 weeks without running it fades and turns dashed.
        </p>
      </section>
    </>
  );
}
