import Link from "next/link";
import { addDays, duration, label, today } from "@/lib/dates";
import { recoveryZone, type WhoopDay } from "@/lib/whoop";

export const ZONE = {
  green: { text: "text-lime-400", word: "Ready to push", fill: "#a3e635" },
  yellow: { text: "text-amber-400", word: "Go steady", fill: "#fbbf24" },
  red: { text: "text-rose-400", word: "Take it easy", fill: "#fb7185" },
  none: { text: "text-zinc-400", word: "", fill: "#3f3f46" },
} as const;

/** Home: this morning's WHOOP recovery, last night's sleep and yesterday's strain. Opens the Recovery page. */
export default function RecoveryCard({ days }: { days: WhoopDay[] }) {
  const day = today();
  const latest = [...days].reverse().find((d) => d.recovery != null || d.sleep_s != null);
  const yesterday = days.find((d) => d.day === addDays(day, -1));
  const z = ZONE[recoveryZone(latest?.recovery ?? null)];
  const when = !latest || latest.day === day ? "today" : label(latest.day, { weekday: "short", day: "numeric", month: "short" });

  return (
    <Link href="/recovery" className="card mb-4 block active:bg-zinc-800/70">
      <p className="label flex items-center justify-between">
        Recovery {when} <span className="text-zinc-500">›</span>
      </p>
      {!latest ? (
        <p className="mt-1 text-sm text-zinc-400">WHOOP is connected. Your recovery shows here once WHOOP has scored a night&apos;s sleep.</p>
      ) : (
        <div className="mt-1 grid grid-cols-3 items-end gap-2">
          <div>
            <p className={`text-4xl font-bold tabular-nums ${z.text}`}>{latest.recovery != null ? `${Math.round(latest.recovery)}%` : "–"}</p>
            {z.word && <p className={`text-sm ${z.text}`}>{z.word}</p>}
          </div>
          <div>
            <p className="text-2xl font-bold tabular-nums">{latest.sleep_s != null ? duration(latest.sleep_s) : "–"}</p>
            <p className="text-sm text-zinc-400">sleep{latest.sleep_perf != null ? ` · ${Math.round(latest.sleep_perf)}%` : ""}</p>
          </div>
          <div>
            <p className="text-2xl font-bold tabular-nums text-sky-400">{yesterday?.strain != null ? yesterday.strain.toFixed(1) : "–"}</p>
            <p className="text-sm text-zinc-400">strain yesterday</p>
          </div>
        </div>
      )}
    </Link>
  );
}
