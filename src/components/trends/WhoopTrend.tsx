import Link from "next/link";
import WhoopChart, { type DayDetail } from "./WhoopChart";
import { activitiesBetween } from "@/lib/data";
import { addDays, label, today } from "@/lib/dates";
import { PERIODS, WHOOP_METRICS, average, breakdown, periodDates, type DayValue, type WhoopMetric } from "@/lib/trends";
import { syncWhoopIfStale, whoopConnected, whoopDays } from "@/lib/whoop";

/** Recovery, strain or sleep over a week, month or 6 months, against the period before. */
export default async function WhoopTrend({ metric, period: periodId, back }: { metric: WhoopMetric; period?: string; back: number }) {
  const m = WHOOP_METRICS[metric];
  const period = PERIODS.find((p) => p.id === periodId) ?? PERIODS[1];
  await syncWhoopIfStale();
  const now = today();
  const { start, end } = periodDates(period, back, now);
  const prev = periodDates(period, back + 1, now);
  const [connected, rows, acts] = await Promise.all([whoopConnected(), whoopDays(prev.start, end), activitiesBetween(start, end)]);

  if (!connected && !rows.length)
    return (
      <div className="card py-10 text-center text-zinc-400">
        WHOOP isn&apos;t connected yet. <Link href="/settings" className="text-lime-400 underline">Set it up in Settings</Link>.
      </div>
    );

  const value = (day: string): number | null => {
    const r = rows.find((x) => x.day === day);
    if (!r) return null;
    if (metric === "recovery") return r.recovery;
    if (metric === "strain") return r.strain;
    if (metric === "calories") return r.kcal;
    return r.sleep_s != null ? r.sleep_s / 3600 : null;
  };
  const series = (from: string, to: string): DayValue[] => {
    const out: DayValue[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) out.push({ day: d, v: value(d) });
    return out;
  };
  const points = series(start, end);
  const skip = m.skipToday ? now : undefined;
  const avg = average(points, skip);
  const prevAvg = average(series(prev.start, prev.end), skip);
  const diff = avg != null && prevAvg != null ? avg - prevAvg : null;
  const bands = breakdown(points.filter((p) => p.day !== skip), m.bands);
  const total = bands.reduce((t, b) => t + b.count, 0);

  const details: DayDetail[] = points.map(({ day }) => {
    const r = rows.find((x) => x.day === day);
    return {
      day,
      recovery: r?.recovery ?? null,
      sleep: r?.sleep_s ?? null,
      sleepPerf: r?.sleep_perf ?? null,
      strain: r?.strain ?? null,
      kcal: r?.kcal ?? null,
      sessions: acts.filter((a) => a.day === day && a.source !== "plan").map((a) => ({ name: a.name, kind: a.kind, strain: a.strain ?? null })),
    };
  });

  const href = (p: string, b: number) => `/trends?m=${metric}${p !== "m" ? `&p=${p}` : ""}${b ? `&back=${b}` : ""}`;
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const range = `${label(start, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "2-digit" }) })} – ${label(end, { day: "numeric", month: "short", year: "2-digit" })}`;
  const word = metric === "calories" ? "calories burned" : metric;

  return (
    <>
      <section className="mb-4 flex items-start justify-between gap-3">
        <div>
          <p className="label">Average</p>
          <p className="text-4xl font-bold tabular-nums">{avg != null ? m.fmt(avg) : "–"}</p>
          {diff != null && Math.abs(diff) > 0.001 && (
            <p className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-xs font-semibold text-zinc-200">
              {diff > 0 ? "▲" : "▼"} {m.delta(diff)} vs prior {period.word}
            </p>
          )}
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex rounded-xl bg-white/5 p-1">
            {PERIODS.map((p) => (
              <Link
                key={p.id}
                href={href(p.id, 0)}
                replace
                className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold ${p.id === period.id ? "bg-white/10 text-white" : "text-zinc-400"}`}
              >
                {p.label}
              </Link>
            ))}
          </div>
          <div className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-zinc-200">
            <Link href={href(period.id, back + 1)} replace className="px-2 py-1 text-lg leading-none text-zinc-300" aria-label="Earlier">
              ‹
            </Link>
            <span className="tabular-nums">{range}</span>
            {back > 0 ? (
              <Link href={href(period.id, back - 1)} replace className="px-2 py-1 text-lg leading-none text-zinc-300" aria-label="Later">
                ›
              </Link>
            ) : (
              <span className="px-2 py-1 text-lg leading-none text-zinc-700">›</span>
            )}
          </div>
        </div>
      </section>

      {avg != null && prevAvg != null && (
        <p className="mb-4 text-[15px] leading-snug text-zinc-200">
          Your average {word} this {period.word === "6 months" ? "6 months" : period.word} ({m.fmt(avg)}) was{" "}
          {Math.abs(avg - prevAvg) < 0.05 ? "the same as" : avg > prevAvg ? "above" : "below"} the {period.word} before ({m.fmt(prevAvg)}).
        </p>
      )}

      <section className="card mb-3">
        <WhoopChart metric={metric} period={period.id} points={points} details={details} today={now} />
        {m.skipToday && back === 0 && <p className="mt-2 text-xs text-zinc-500">The average leaves out today, as it&apos;s not finished yet.</p>}
      </section>

      {total > 0 && (
        <section className="card">
          <h2 className="label mb-3">{m.title} breakdown (days)</h2>
          <div className="mb-3 flex h-3 gap-0.5 overflow-hidden rounded-full">
            {bands.filter((b) => b.count).map((b) => (
              <div key={b.name} style={{ flexGrow: b.count, background: b.color }} />
            ))}
          </div>
          <ul className="space-y-1.5">
            {bands.map((b) => (
              <li key={b.name} className="flex items-center gap-3 text-sm">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: b.color }} />
                <span className="w-8 font-semibold tabular-nums">{b.count}×</span>
                <span className="text-zinc-300">{b.name}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
