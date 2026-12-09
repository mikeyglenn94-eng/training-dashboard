import Link from "next/link";
import Shell from "@/components/Shell";
import RecoveryCharts, { type DayInfo } from "@/components/RecoveryCharts";
import { activitiesBetween } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { syncWhoopIfStale, whoopConnected, whoopDays } from "@/lib/whoop";

export const metadata = { title: "Recovery" };

const RANGES = [
  { id: "2w", label: "2W", days: 14 },
  { id: "1m", label: "1M", days: 30 },
  { id: "3m", label: "3M", days: 91 },
  { id: "6m", label: "6M", days: 182 },
] as const;

export default async function Recovery({ searchParams }: PageProps<"/recovery">) {
  const { range: r } = await searchParams;
  const range = RANGES.find((x) => x.id === r) ?? RANGES[1];
  await syncWhoopIfStale();
  const to = today();
  const from = addDays(to, -(range.days - 1));
  const [connected, days, acts] = await Promise.all([whoopConnected(), whoopDays(from, to), activitiesBetween(from, to)]);

  // Every day in the range, so the charts have a slot for days with no data.
  const info: DayInfo[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const w = days.find((x) => x.day === d);
    info.push({
      day: d,
      recovery: w?.recovery ?? null,
      sleep: w?.sleep_s ?? null,
      sleepPerf: w?.sleep_perf ?? null,
      strain: w?.strain ?? null,
      sessions: acts
        .filter((a) => a.day === d && a.source !== "plan")
        .map((a) => ({ name: a.name, kind: a.kind, strain: a.strain ?? null })),
    });
  }

  return (
    <Shell help="recovery" title="Recovery" subtitle="From WHOOP" action={<Link href="/" className="pb-1 text-sm text-zinc-400">Back</Link>}>
      {!connected && !days.length ? (
        <div className="card py-10 text-center text-zinc-400">
          WHOOP isn&apos;t connected yet. <Link href="/settings" className="text-lime-400 underline">Set it up in Settings</Link>.
        </div>
      ) : (
        <>
          <div className="mb-3 flex gap-1 rounded-xl bg-white/5 p-1">
            {RANGES.map((x) => (
              <Link
                key={x.id}
                href={x.id === "1m" ? "/recovery" : `/recovery?range=${x.id}`}
                replace
                className={`flex-1 rounded-lg py-1.5 text-center text-sm font-medium ${x.id === range.id ? "bg-white/10 text-white" : "text-zinc-400"}`}
              >
                {x.label}
              </Link>
            ))}
          </div>
          <RecoveryCharts key={range.id} days={info} />
        </>
      )}
    </Shell>
  );
}
