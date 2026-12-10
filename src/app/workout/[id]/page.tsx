import Link from "next/link";
import { notFound } from "next/navigation";
import Shell from "@/components/Shell";
import { activitiesBetween, plannedBetween, withWods } from "@/lib/data";
import { scheduleBack } from "@/lib/back";
import { TZ, label, today } from "@/lib/dates";
import { sportName, syncWhoopIfStale, whoopWorkout } from "@/lib/whoop";

export const metadata = { title: "Workout" };

/** WHOOP's heart-rate zones, as a share of max heart rate. */
const ZONES = [
  { name: "Zone 0", range: "under 50%", color: "#52525b" },
  { name: "Zone 1", range: "50–60%", color: "#7dd3fc" },
  { name: "Zone 2", range: "60–70%", color: "#38bdf8" },
  { name: "Zone 3", range: "70–80%", color: "#a3e635" },
  { name: "Zone 4", range: "80–90%", color: "#fbbf24" },
  { name: "Zone 5", range: "90–100%", color: "#fb7185" },
];

/** 2269 → "37:49", 4000 → "1:06:40". */
function clock(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(Math.round(s % 60)).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** One workout recorded in WHOOP: strain, time, heart rate and time in each zone. */
export default async function WorkoutPage({ params, searchParams }: PageProps<"/workout/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  await syncWhoopIfStale();
  const w = await whoopWorkout(decodeURIComponent(id));
  if (!w) notFound();

  // The name it has in the app (e.g. the planned WOD it counted for), and that plan's notes.
  const [acts, planned] = await Promise.all([activitiesBetween(w.day, w.day), plannedBetween(w.day, w.day)]);
  const act = withWods(acts, planned, today()).find((a) => a.whoopId === w.id);
  const plan = act?.plannedId ? planned.find((p) => p.id === act.plannedId) : undefined;
  const back = typeof sp.back === "string" ? scheduleBack(sp.back, w.day) : "/";

  const secs = Math.max(0, w.end - w.start);
  const zones = w.zones ?? [];
  const zoneTotal = zones.reduce((t, z) => t + z, 0);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(w.start * 1000));

  return (
    <Shell
      help="workout"
      title={act?.name ?? sportName(w.sport)}
      subtitle={`${label(w.day, { weekday: "long", day: "numeric", month: "short" })} · ${time}`}
      action={<Link href={back} className="pb-1 text-sm text-zinc-400">Back</Link>}
    >
      <section className="card mb-3">
        <div className="grid grid-cols-3 gap-y-4 text-center">
          <Stat value={w.strain != null ? w.strain.toFixed(1) : "–"} name="Strain" color="#38bdf8" />
          <Stat value={clock(secs)} name="Time" />
          <Stat value={w.kj != null ? String(Math.round(w.kj / 4.184)) : "–"} name="Calories" />
          <Stat value={w.avg_hr != null ? String(Math.round(w.avg_hr)) : "–"} name="Avg heart rate" />
          <Stat value={w.max_hr != null ? String(Math.round(w.max_hr)) : "–"} name="Max heart rate" />
          <Stat value={sportName(w.sport)} name="Logged as" small />
        </div>
      </section>

      <section className="card mb-3">
        <h2 className="label mb-3">Heart rate zones</h2>
        {zoneTotal ? (
          <ul className="space-y-2.5">
            {[...ZONES.keys()].reverse().map((i) => {
              const s = zones[i] ?? 0;
              const pct = (s / zoneTotal) * 100;
              return (
                <li key={i} className="flex items-center gap-3 text-sm">
                  <div className="w-16 shrink-0">
                    <p className="font-medium text-zinc-200">{ZONES[i].name}</p>
                    <p className="text-[11px] text-zinc-500">{ZONES[i].range}</p>
                  </div>
                  <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/5">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: ZONES[i].color }} />
                  </div>
                  <p className="w-20 shrink-0 text-right tabular-nums text-zinc-300">
                    {clock(s)} <span className="text-zinc-500">{Math.round(pct)}%</span>
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-zinc-500">No zone data from WHOOP for this one yet. It appears once WHOOP has scored the workout.</p>
        )}
        <p className="mt-3 text-[11px] text-zinc-500">
          Zones are a share of your max heart rate. WHOOP doesn&apos;t share the minute-by-minute heart rate line with other apps, only these totals.
        </p>
      </section>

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
