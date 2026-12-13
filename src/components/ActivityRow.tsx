import Link from "@/components/AppLink";
import type { Activity } from "@/lib/data";
import { tonnage } from "@/lib/data";
import { duration, label } from "@/lib/dates";
import { kindInfo, km } from "@/lib/sports";

export default function ActivityRow({ a, showDate = true }: { a: Activity; showDate?: boolean }) {
  const k = kindInfo(a.kind);
  const detail =
    a.source === "manual"
      ? [
          `${a.exercises?.length ?? 0} exercises`,
          tonnage(a.exercises) ? `${Math.round(tonnage(a.exercises)).toLocaleString("en-GB")} kg total` : "",
        ]
      : [
          a.distance_m ? `${km(a.distance_m)} km` : "",
          a.moving_s ? duration(a.moving_s) : "",
          a.kind === "run" && a.distance_m > 500 ? pace(a.moving_s, a.distance_m) : "",
          a.avg_hr ? `${Math.round(a.avg_hr)} bpm` : "",
        ];
  const body = (
    <div className="flex items-center gap-3 py-3">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${k.dot}`} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{a.name}</p>
        <p className="truncate text-sm text-zinc-400">
          {a.strain != null && <span className="font-medium text-sky-400">Strain {a.strain.toFixed(1)}</span>}
          {a.strain != null && detail.some(Boolean) && " · "}
          {detail.filter(Boolean).join(" · ")}
        </p>
      </div>
      {showDate && (
        <span className="shrink-0 text-xs text-zinc-500">{label(a.day, { weekday: "short", day: "numeric", month: "short" })}</span>
      )}
    </div>
  );
  if (a.source === "manual") return <Link href={a.plannedId ? `/session/${a.plannedId}` : `/lifts/${a.id.slice(1)}`}>{body}</Link>;
  // Anything WHOOP recorded opens its heart-rate page.
  if (a.whoopId) return <Link href={`/workout/${encodeURIComponent(a.whoopId)}`}>{body}</Link>;
  return body;
}

function pace(seconds: number, meters: number) {
  const s = Math.round(seconds / (meters / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}/km`;
}
