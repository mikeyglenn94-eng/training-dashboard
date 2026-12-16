import { syncUpTo } from "@/lib/background";
import SyncRefresh from "@/components/SyncRefresh";
import Link from "@/components/AppLink";
import { notFound } from "next/navigation";
import Shell from "@/components/Shell";
import HrZones, { clock } from "@/components/HrZones";
import { activityCalories } from "@/lib/strava";
import { activitiesBetween, plannedBetween, withWods } from "@/lib/data";
import { scheduleBack } from "@/lib/back";
import { TZ, label, today } from "@/lib/dates";
import { sportName, syncWhoopIfStale, whoopWorkout } from "@/lib/whoop";

export const metadata = { title: "Workout" };

/** One workout recorded in WHOOP: strain, time, heart rate and time in each zone. */
export default async function WorkoutPage({ params, searchParams }: PageProps<"/workout/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const syncing = await syncUpTo(() => syncWhoopIfStale());
  const w = await whoopWorkout(decodeURIComponent(id));
  if (!w) notFound();

  // The name it has in the app (e.g. the planned WOD it counted for), and that plan's notes.
  const [acts, planned] = await Promise.all([activitiesBetween(w.day, w.day), plannedBetween(w.day, w.day)]);
  const act = withWods(acts, planned, today()).find((a) => a.whoopId === w.id);
  const plan = act?.plannedId ? planned.find((p) => p.id === act.plannedId) : undefined;
  const back = typeof sp.back === "string" ? scheduleBack(sp.back, w.day) : "/";

  const secs = Math.max(0, w.end - w.start);
  // A run (or anything) the watch also recorded: use the watch's calories (Garmin), else WHOOP's.
  const watchKcal = act?.source === "strava" ? await activityCalories(act.id.slice(1)) : null;
  const kcal = watchKcal ?? (w.kj != null ? Math.round(w.kj / 4.184) : null);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(w.start * 1000));

  return (
    <Shell
      help="workout"
      title={act?.name ?? sportName(w.sport)}
      subtitle={`${label(w.day, { weekday: "long", day: "numeric", month: "short" })} · ${time}`}
      action={<Link href={back} className="pb-1 text-sm text-zinc-400">Back</Link>}
    >
      {syncing && <SyncRefresh />}
      <section className="card mb-3">
        <div className="grid grid-cols-3 gap-y-4 text-center">
          <Stat value={w.strain != null ? w.strain.toFixed(1) : "–"} name="Strain" color="#38bdf8" />
          <Stat value={clock(secs)} name="Time" />
          <Stat value={kcal != null ? String(kcal) : "–"} name={watchKcal != null ? "Calories (Garmin)" : "Calories"} />
          <Stat value={w.avg_hr != null ? String(Math.round(w.avg_hr)) : "–"} name="Avg heart rate" />
          <Stat value={w.max_hr != null ? String(Math.round(w.max_hr)) : "–"} name="Max heart rate" />
          <Stat value={sportName(w.sport)} name="Logged as" small />
        </div>
      </section>

      <HrZones zones={w.zones} />

      {plan && plan.notes.trim() && (
        <section className="card mb-3">
          <h2 className="label mb-2">Plan</h2>
          <ul className="space-y-1 text-zinc-300">
            {plan.notes.split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => <li key={i}>{l}</li>)}
          </ul>
        </section>
      )}
    </Shell>
  );
}

function Stat({ value, name, color, small }: { value: string; name: string; color?: string; small?: boolean }) {
  return (
    <div>
      <p className={`${small ? "text-base leading-7" : "text-2xl"} font-bold tabular-nums`} style={color ? { color } : undefined}>
        {value}
      </p>
      <p className="text-[11px] text-zinc-500">{name}</p>
    </div>
  );
}
