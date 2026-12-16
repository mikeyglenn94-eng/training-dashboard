import { syncUpTo } from "@/lib/background";
import SyncRefresh from "@/components/SyncRefresh";
import Link from "@/components/AppLink";
import WhoopChart, { type DayDetail } from "./WhoopChart";
import { activitiesBetween } from "@/lib/data";
import { addDays, label, today } from "@/lib/dates";
import { PERIODS, WHOOP_METRICS, average, averageClock, breakdown, clockOf, periodDates, type DayValue, type WhoopMetric } from "@/lib/trends";
import { syncWhoopIfStale, whoopConnected, whoopDays, type WhoopDay } from "@/lib/whoop";
import { duration } from "@/lib/dates";
import SleepStages from "./SleepStages";

/** Recovery, strain or sleep over a week, month or 6 months, against the period before. */
export default async function WhoopTrend({ metric, period: periodId, back }: { metric: WhoopMetric; period?: string; back: number }) {
  const m = WHOOP_METRICS[metric];
  const period = PERIODS.find((p) => p.id === periodId) ?? PERIODS[1];
  const syncing = await syncUpTo(() => syncWhoopIfStale());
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
    if (metric === "hrv") return r.hrv;
    if (metric === "rhr") return r.rhr;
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
      hrv: r?.hrv ?? null,
      rhr: r?.rhr ?? null,
      stages: r && r.deep_s != null ? { deep: r.deep_s, rem: r.rem_s ?? 0, light: r.light_s ?? 0, awake: r.awake_s ?? 0 } : null,
      bed: r?.bed_min ?? null,
      wake: r?.wake_min ?? null,
      sessions: acts.filter((a) => a.day === day && a.source !== "plan").map((a) => ({ name: a.name, kind: a.kind, strain: a.strain ?? null })),
    };
  });

  const href = (p: string, b: number) => `/trends?m=${metric}${p !== "m" ? `&p=${p}` : ""}${b ? `&back=${b}` : ""}`;
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const range = `${label(start, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "2-digit" }) })} – ${label(end, { day: "numeric", month: "short", year: "2-digit" })}`;
  const word = metric === "calories" ? "calories burned" : metric === "hrv" ? "HRV" : metric === "rhr" ? "resting heart rate" : metric;
  const inPeriod = rows.filter((r) => r.day >= start && r.day <= end);
  const inPrev = rows.filter((r) => r.day >= prev.start && r.day <= prev.end);

  return (
    <>
      {syncing && <SyncRefresh />}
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

      {metric === "recovery" && <RecoveryBreakdown now={inPeriod} before={inPrev} period={period.word} />}
      {metric === "sleep" && <SleepBreakdown now={inPeriod} before={inPrev} period={period.word} />}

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

const mean = (xs: (number | null | undefined)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** One row: name, this period's average, and the change from the period before. */
function Row({ name, now, before, fmt, href, better }: { name: string; now: number | null; before: number | null; fmt: (v: number) => string; href?: string; better?: "up" | "down" }) {
  const diff = now != null && before != null ? now - before : null;
  const shown = diff != null && fmt(Math.abs(diff)) !== fmt(0);
  const good = diff == null || !better ? null : better === "up" ? diff > 0 : diff < 0;
  const body = (
    <>
      <span className="text-zinc-300">{name}</span>
      <span className="ml-auto font-semibold tabular-nums">{now != null ? fmt(now) : "–"}</span>
      <span className={`w-20 text-right text-xs tabular-nums ${good == null ? "text-zinc-500" : good ? "text-lime-400" : "text-amber-400"}`}>
        {shown ? `${diff! > 0 ? "▲" : "▼"} ${fmt(Math.abs(diff!))}` : ""}
      </span>
      {href ? <span className="w-3 text-zinc-500">›</span> : <span className="w-3" />}
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} className="flex items-center gap-2 py-2">
          {body}
        </Link>
      ) : (
        <div className="flex items-center gap-2 py-2">{body}</div>
      )}
    </li>
  );
}

function RecoveryBreakdown({ now, before, period }: { now: WhoopDay[]; before: WhoopDay[]; period: string }) {
  const a = (k: keyof WhoopDay, rows: WhoopDay[]) => mean(rows.map((r) => r[k] as number | null));
  if (a("hrv", now) == null && a("rhr", now) == null) return null;
  return (
    <section className="card mb-3">
      <h2 className="label">What&apos;s behind it</h2>
      <p className="mb-1 text-xs text-zinc-500">Averages, with the change from the {period} before.</p>
      <ul className="divide-y divide-white/5 text-sm">
        <Row name="HRV" now={a("hrv", now)} before={a("hrv", before)} fmt={(v) => `${Math.round(v)} ms`} href="/trends?m=hrv" better="up" />
        <Row name="Resting heart rate" now={a("rhr", now)} before={a("rhr", before)} fmt={(v) => `${Math.round(v)} bpm`} href="/trends?m=rhr" better="down" />
        <Row name="Blood oxygen" now={a("spo2", now)} before={a("spo2", before)} fmt={(v) => `${v.toFixed(1)}%`} />
        <Row name="Skin temperature" now={a("skin_temp", now)} before={a("skin_temp", before)} fmt={(v) => `${v.toFixed(1)}°C`} />
        <Row name="Breathing rate" now={a("resp_rate", now)} before={a("resp_rate", before)} fmt={(v) => `${v.toFixed(1)}/min`} />
      </ul>
      <p className="mt-2 text-xs text-zinc-500">Higher HRV and lower resting heart rate usually mean you&apos;re better recovered.</p>
    </section>
  );
}

function SleepBreakdown({ now, before, period }: { now: WhoopDay[]; before: WhoopDay[]; period: string }) {
  const a = (k: keyof WhoopDay, rows: WhoopDay[]) => mean(rows.map((r) => r[k] as number | null));
  const staged = now.filter((r) => r.deep_s != null);
  const hm = (v: number) => duration(Math.round(v));
  const pct = (v: number) => `${Math.round(v)}%`;
  const bed = averageClock(now.map((r) => r.bed_min));
  const wake = averageClock(now.map((r) => r.wake_min));
  const need = a("sleep_need_s", now);
  const got = a("sleep_s", now);
  if (!staged.length && got == null) return null;
  return (
    <section className="card mb-3">
      <h2 className="label">Sleep breakdown</h2>
      <p className="mb-3 text-xs text-zinc-500">Average night, with the change from the {period} before.</p>
      {staged.length > 0 && (
        <div className="mb-3">
          <SleepStages
            stages={{
              deep: mean(staged.map((r) => r.deep_s)) ?? 0,
              rem: mean(staged.map((r) => r.rem_s)) ?? 0,
              light: mean(staged.map((r) => r.light_s)) ?? 0,
              awake: mean(staged.map((r) => r.awake_s)) ?? 0,
            }}
          />
        </div>
      )}
      {(bed != null || wake != null) && (
        <p className="mb-1 text-sm text-zinc-300">
          Usually asleep around <span className="font-semibold text-white">{bed != null ? clockOf(bed) : "–"}</span> and awake around{" "}
          <span className="font-semibold text-white">{wake != null ? clockOf(wake) : "–"}</span>.
        </p>
      )}
      <ul className="divide-y divide-white/5 text-sm">
        <Row name="Sleep you needed" now={need} before={a("sleep_need_s", before)} fmt={hm} />
        <Row name="Sleep you got" now={got} before={a("sleep_s", before)} fmt={hm} better="up" />
        <Row name="Deep sleep" now={a("deep_s", now)} before={a("deep_s", before)} fmt={hm} better="up" />
        <Row name="REM sleep" now={a("rem_s", now)} before={a("rem_s", before)} fmt={hm} better="up" />
        <Row name="Sleep performance" now={a("sleep_perf", now)} before={a("sleep_perf", before)} fmt={pct} better="up" />
        <Row name="Efficiency (asleep while in bed)" now={a("sleep_eff", now)} before={a("sleep_eff", before)} fmt={pct} better="up" />
        <Row name="Consistency (same times each night)" now={a("sleep_consistency", now)} before={a("sleep_consistency", before)} fmt={pct} better="up" />
        <Row name="Times woken up" now={a("disturbances", now)} before={a("disturbances", before)} fmt={(v) => v.toFixed(1)} better="down" />
      </ul>
    </section>
  );
}
