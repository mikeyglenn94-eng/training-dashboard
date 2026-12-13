import { syncUpTo } from "@/lib/background";
import Link from "@/components/AppLink";
import { notFound, redirect } from "next/navigation";
import Shell from "@/components/Shell";
import PlanEditButton from "@/components/PlanEditButton";
import { sql } from "@/lib/db";
import { activitiesBetween, plannedBetween, withWods } from "@/lib/data";
import { scheduleBack } from "@/lib/back";
import { duration, label, today } from "@/lib/dates";
import { compareLaps, diffColor, plannedKm, secToPace, targetPaces } from "@/lib/running";
import { km, sportToKind, type Kind } from "@/lib/sports";
import { activityCalories, activityLaps, syncIfStale } from "@/lib/strava";
import { whoopWorkout } from "@/lib/whoop";
import HrZones from "@/components/HrZones";
import { uid } from "@/lib/user";

export const metadata = { title: "Run" };

export default async function RunPage({ params, searchParams }: PageProps<"/run/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const n = Number(id);
  if (!Number.isInteger(n)) notFound();
  const [p] = await sql("SELECT * FROM planned WHERE id = $1 AND user_id = $2", [n, await uid()]);
  // Already deleted (e.g. a stale tab): just go to the calendar.
  if (!p) redirect(scheduleBack(sp.back, ""));
  if (p.kind === "strength") redirect(`/session/${n}${sp.back ? `?back=${encodeURIComponent(String(sp.back))}` : ""}`);
  const back = scheduleBack(sp.back, p.day);
  // A WOD done and logged in WHOOP: show that workout's page.
  if (p.kind === "wod") {
    const [acts, planned] = await Promise.all([activitiesBetween(p.day, p.day), plannedBetween(p.day, p.day)]);
    const w = withWods(acts, planned, today()).find((a) => a.plannedId === n && a.source === "whoop");
    if (w?.whoopId) redirect(`/workout/${encodeURIComponent(w.whoopId)}?back=${encodeURIComponent(back)}`);
  }

  await syncUpTo(() => syncIfStale());
  const rows = await sql("SELECT * FROM activities WHERE day = $1 AND user_id = $2 ORDER BY start_epoch", [p.day, await uid()]);
  const runs = rows.filter((r) => sportToKind(r.sport) === p.kind);
  const targets = targetPaces(`${p.title}\n${p.notes}`);
  const planKm = plannedKm(p.title, p.notes);
  const lines = String(p.notes).split("\n").map((l) => l.trim()).filter(Boolean);

  const dayActs = new Map((await activitiesBetween(p.day, p.day)).map((a) => [a.id, a]));
  const details = await Promise.all(
    runs.map(async (r) => {
      const whoopId = dayActs.get(`s${r.id}`)?.whoopId;
      const [laps, kcal, whoop] = await Promise.all([activityLaps(r.id), activityCalories(r.id), whoopId ? whoopWorkout(whoopId) : null]);
      return { r, laps, kcal, whoop, ...compareLaps(laps, targets) };
    }),
  );

  return (
    <Shell
      help="run"
      title={p.title}
      subtitle={label(p.day, { weekday: "long", day: "numeric", month: "short" })}
      action={<Link href={back} className="pb-1 text-sm text-zinc-400">Back</Link>}
    >
      <section className="card mb-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="label">Plan</h2>
          <PlanEditButton back={back} plan={{ id: p.id, day: p.day, kind: p.kind as Kind, title: p.title, notes: p.notes }} />
        </div>
        {lines.length ? (
          <ul className="space-y-1 text-zinc-300">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
        ) : (
          <p className="text-zinc-500">No details.</p>
        )}
      </section>

      {details.length === 0 ? (
        <section className="card text-center text-zinc-400">
          <p>Not done yet.</p>
          <p className="mt-1 text-sm text-zinc-500">When this run reaches Strava it shows up here with your paces.</p>
        </section>
      ) : (
        details.map(({ r, laps, kcal, whoop, groups, lapTargets }) => {
          const avg = r.distance_m ? r.moving_s / (r.distance_m / 1000) : 0;
          const distDiff = planKm ? r.distance_m / 1000 - planKm : null;
          return (
            <div key={r.id} className="mb-3 space-y-3">
              <section className="card">
                <h2 className="label mb-2">What you did</h2>
                <p className="font-semibold">{r.name}</p>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                  <Fig label="Distance" value={`${km(r.distance_m)} km`} sub={distDiff == null ? "" : `${distDiff >= 0 ? "+" : ""}${distDiff.toFixed(1)} vs plan`} />
                  <Fig label="Time" value={duration(r.moving_s)} />
                  <Fig label="Avg pace" value={avg ? `${secToPace(avg)}/km` : "-"} />
                  <Fig label="Avg HR" value={r.avg_hr ? `${Math.round(r.avg_hr)} bpm` : "-"} />
                  <Fig label="Calories" value={kcal != null ? String(kcal) : "-"} />
                  <Fig label="Strain" value={dayActs.get(`s${r.id}`)?.strain != null ? dayActs.get(`s${r.id}`)!.strain!.toFixed(1) : "-"} />
                </div>
              </section>

              {whoop && <HrZones zones={whoop.zones} />}

              {groups.length > 0 && (
                <section className="card">
                  <h2 className="label mb-2">Pace vs target</h2>
                  <ul className="divide-y divide-white/5">
                    {groups.map((g) => (
                      <li key={g.target} className="flex items-center justify-between py-2">
                        <span>
                          <span className="font-medium">Target {secToPace(g.target)}/km</span>
                          <span className="block text-xs text-zinc-500">{g.laps} {g.laps === 1 ? "lap" : "laps"}</span>
                        </span>
                        <span className="text-right">
                          <span className={`text-lg font-bold tabular-nums ${diffColor(g.diff)}`}>{secToPace(g.avg)}</span>
                          <span className="block text-xs text-zinc-400">
                            {Math.abs(g.diff) < 1 ? "spot on" : `${Math.round(Math.abs(g.diff))}s ${g.diff > 0 ? "slow" : "fast"}`}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {laps.length > 1 && (
                <section className="card">
                  <h2 className="label mb-2">Laps</h2>
                  <div className="grid grid-cols-[2rem_1fr_1fr_1fr] gap-y-1.5 text-sm tabular-nums">
                    <span className="text-zinc-500">#</span>
                    <span className="text-zinc-500">Dist</span>
                    <span className="text-zinc-500">Pace</span>
                    <span className="text-right text-zinc-500">{targets.length ? "vs target" : "Time"}</span>
                    {laps.map((l, i) => {
                      const pace = l.distance_m ? l.moving_s / (l.distance_m / 1000) : 0;
                      const t = lapTargets[i];
                      return (
                        <div key={i} className="contents">
                          <span className="text-zinc-500">{i + 1}</span>
                          <span>{l.distance_m >= 1000 ? `${(l.distance_m / 1000).toFixed(2)} km` : `${Math.round(l.distance_m)} m`}</span>
                          <span className={t ? diffColor(pace - t) : ""}>{pace ? secToPace(pace) : "-"}</span>
                          <span className="text-right text-zinc-400">
                            {t ? `${pace - t >= 0 ? "+" : "-"}${Math.round(Math.abs(pace - t))}s @ ${secToPace(t)}` : duration(l.moving_s)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {targets.length > 0 && (
                    <p className="mt-3 text-xs text-zinc-500">Each lap is matched to the nearest target pace. Green within 5s, amber within 12s.</p>
                  )}
                </section>
              )}
              {laps.length <= 1 && targets.length > 0 && (
                <p className="px-1 text-sm text-zinc-500">No laps on this run, so only the average pace can be compared. Laps come from your watch (auto lap or a workout).</p>
              )}
            </div>
          );
        })
      )}
    </Shell>
  );
}

function Fig({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-white/5 px-2 py-2">
      <p className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</p>
      <p className="font-semibold tabular-nums">{value}</p>
      {sub ? <p className="text-[11px] text-zinc-400">{sub}</p> : null}
    </div>
  );
}
