import { duration, label, today, addDays } from "@/lib/dates";
import { recoveryZone, type WhoopDay } from "@/lib/whoop";

const ZONE = {
  green: { text: "text-lime-400", bar: "bg-lime-400", word: "Ready to push" },
  yellow: { text: "text-amber-400", bar: "bg-amber-400", word: "Go steady" },
  red: { text: "text-rose-400", bar: "bg-rose-400", word: "Take it easy" },
  none: { text: "text-zinc-400", bar: "bg-zinc-700", word: "" },
} as const;

/** Home: this morning's WHOOP recovery, last night's sleep, and the last 14 days as small bars. */
export default function RecoveryCard({ days }: { days: WhoopDay[] }) {
  const day = today();
  const latest = [...days].reverse().find((d) => d.recovery != null || d.sleep_s != null);
  const yesterday = days.find((d) => d.day === addDays(day, -1));
  const bars = Array.from({ length: 14 }, (_, i) => {
    const d = addDays(day, i - 13);
    return { day: d, r: days.find((x) => x.day === d)?.recovery ?? null };
  });

  if (!latest)
    return (
      <section className="card mb-4">
        <p className="label">Recovery</p>
        <p className="mt-1 text-sm text-zinc-400">WHOOP is connected. Your recovery shows here once WHOOP has scored a night&apos;s sleep.</p>
      </section>
    );

  const z = ZONE[recoveryZone(latest.recovery)];
  const when = latest.day === day ? "today" : label(latest.day, { weekday: "short", day: "numeric", month: "short" });
  const facts = [
    latest.hrv != null && `HRV ${Math.round(latest.hrv)} ms`,
    latest.rhr != null && `Resting HR ${Math.round(latest.rhr)}`,
    latest.sleep_s != null && `Sleep ${duration(latest.sleep_s)}${latest.sleep_perf != null ? ` (${Math.round(latest.sleep_perf)}%)` : ""}`,
    yesterday?.strain != null && `Strain yesterday ${yesterday.strain.toFixed(1)}`,
  ].filter(Boolean) as string[];

  return (
    <section className="card mb-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="label">Recovery {when}</p>
          <p className={`mt-1 text-4xl font-bold tabular-nums ${z.text}`}>
            {latest.recovery != null ? `${Math.round(latest.recovery)}%` : "–"}
          </p>
          {z.word && <p className={`text-sm ${z.text}`}>{z.word}</p>}
        </div>
        <div className="flex h-12 items-end gap-[3px]" aria-label="Recovery, last 14 days">
          {bars.map((b) => (
            <div
              key={b.day}
              title={`${b.day}: ${b.r == null ? "no score" : `${Math.round(b.r)}%`}`}
              className={`w-2 rounded-sm ${ZONE[recoveryZone(b.r)].bar} ${b.day === latest.day ? "" : "opacity-60"}`}
              style={{ height: `${b.r == null ? 6 : Math.max(b.r, 6)}%` }}
            />
          ))}
        </div>
      </div>
      {facts.length > 0 && <p className="mt-3 text-sm text-zinc-300">{facts.join(" · ")}</p>}
    </section>
  );
}
