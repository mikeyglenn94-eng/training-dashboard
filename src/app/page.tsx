import Link from "next/link";
import Shell from "@/components/Shell";
import ActivityRow from "@/components/ActivityRow";
import { activitiesBetween, isDone, plannedBetween } from "@/lib/data";
import { TZ, addDays, duration, label, today, weekStart } from "@/lib/dates";
import { kindInfo, km } from "@/lib/sports";
import { stravaConfigured, stravaConnected, syncIfStale } from "@/lib/strava";
import { getSetting } from "@/lib/db";
import { plannedKm } from "@/lib/running";

export default async function Home() {
  await syncIfStale();
  const day = today();
  const monday = weekStart(day);
  const chartStart = addDays(monday, -7 * 7);

  const [acts, planned, connected, targetSetting] = await Promise.all([
    activitiesBetween(chartStart, addDays(monday, 6)),
    plannedBetween(monday, addDays(monday, 6)),
    stravaConnected(),
    getSetting("weekly_km_target"),
  ]);

  const week = acts.filter((a) => a.day >= monday);
  const cardio = week.filter((a) => a.source === "strava" && a.kind !== "strength");
  const runs = cardio.filter((a) => a.kind === "run");
  const runKm = runs.reduce((t, a) => t + a.distance_m, 0) / 1000;
  const planKm = planned.filter((p) => p.kind === "run").reduce((t, p) => t + (plannedKm(p.title, p.notes) ?? 0), 0);
  const target = targetSetting ? Number(targetSetting) : planKm;
  const targetFrom = targetSetting ? "your target" : "planned";
  const lifts = week.filter((a) => a.kind === "strength");
  const todays = planned.filter((p) => p.day === day);
  const doneCount = planned.filter((p) => isDone(p, week)).length;

  const weeks = Array.from({ length: 8 }, (_, i) => {
    const start = addDays(chartStart, i * 7);
    const end = addDays(start, 6);
    const inWeek = acts.filter((a) => a.day >= start && a.day <= end && a.source === "strava" && a.kind === "run");
    return { start, meters: inWeek.reduce((t, a) => t + a.distance_m, 0) };
  });
  const maxM = Math.max(...weeks.map((w) => w.meters), 1);

  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: TZ }).format(new Date()));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <Shell title={greeting} subtitle={label(day, { weekday: "long", day: "numeric", month: "long" })}>
      {!connected && (
        <Link href="/settings" className="card mb-4 flex items-center justify-between border-orange-500/30 bg-orange-500/10">
          <span>
            <span className="block font-semibold text-orange-300">Connect Strava</span>
            <span className="text-sm text-zinc-300">
              {stravaConfigured() ? "Pull in your runs and rides automatically." : "Strava is not set up yet."}
            </span>
          </span>
          <span className="text-orange-300">→</span>
        </Link>
      )}

      <section className="card mb-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="label">Today</h2>
          <Link href="/schedule" className="text-sm text-lime-400">Plan</Link>
        </div>
        {todays.length === 0 ? (
          <p className="py-2 text-zinc-400">Nothing planned. Rest day, or add something.</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {todays.map((p) => {
              const done = isDone(p, week);
              const k = kindInfo(p.kind);
              return (
                <li key={p.id} className="relative flex items-center gap-3 py-2.5">
                  {p.kind !== "other" && p.kind !== "wod" && (
                    <Link href={p.kind === "strength" ? `/session/${p.id}` : `/run/${p.id}`} className="absolute inset-0" aria-label={`Open ${p.title}`} />
                  )}
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full border text-xs ${done ? "border-lime-400 bg-lime-400 text-zinc-950" : "border-zinc-600"}`}>
                    {done ? "✓" : ""}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`font-medium ${done ? "text-zinc-400 line-through" : ""}`}>{p.title}</p>
                    {p.notes && <p className="truncate text-sm text-zinc-400">{p.notes}</p>}
                  </div>
                  <span className={`text-xs font-medium ${k.color}`}>{k.label}</span>
                </li>
              );
            })}
          </ul>
        )}
        {(() => {
          const lift = todays.find((p) => p.kind === "strength" && !isDone(p, week));
          return lift ? (
            <Link href={`/session/${lift.id}`} className="btn-primary mt-3 w-full">Log {lift.title}</Link>
          ) : null;
        })()}
      </section>

      <section className="mb-4 grid grid-cols-2 gap-3">
        <div className="card col-span-2">
          <div className="flex items-end justify-between">
            <div>
              <p className="label">Running this week</p>
              <p className="mt-1 text-4xl font-bold tabular-nums">
                {km(runKm * 1000)}
                <span className="ml-1 text-xl font-semibold text-zinc-400">{target > 0 ? `of ${Math.round(target * 10) / 10} km` : "km"}</span>
              </p>
            </div>
            <p className="pb-1 text-right text-sm text-zinc-400">
              {runs.length} {runs.length === 1 ? "run" : "runs"}
              <br />
              {duration(runs.reduce((t, a) => t + a.moving_s, 0))}
            </p>
          </div>
          {target > 0 && (
            <>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-zinc-800">
                <div className="h-full rounded-full bg-lime-400" style={{ width: `${Math.min((runKm / target) * 100, 100)}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-zinc-500">
                {runKm >= target ? "Target hit." : `${(Math.round((target - runKm) * 10) / 10).toFixed(1)} km to go`} · {targetFrom}
              </p>
            </>
          )}
        </div>
        <Stat label="Cardio time" value={duration(cardio.reduce((t, a) => t + a.moving_s, 0))} sub="all cardio" />
        <Stat label="Lifts" value={String(lifts.length)} sub={lifts.length === 1 ? "session" : "sessions"} />
        <Stat label="Plan" value={planned.length ? `${doneCount}/${planned.length}` : "None"} sub="done this week" />
        <Stat label="Active days" value={String(new Set(week.map((a) => a.day)).size)} sub="of 7" />
      </section>

      <section className="card mb-4">
        <h2 className="label mb-4">Km run, last 8 weeks</h2>
        <div className="flex h-32 items-end gap-2">
          {weeks.map((w, i) => (
            <div key={w.start} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <span className="text-[10px] text-zinc-500">{w.meters ? Math.round(w.meters / 1000) : ""}</span>
              <div
                className={`w-full rounded-md ${i === 7 ? "bg-lime-400" : "bg-zinc-700"}`}
                style={{ height: `${Math.max((w.meters / maxM) * 100, 3)}%` }}
              />
              <span className="text-[10px] text-zinc-500">{label(w.start, { day: "numeric", month: "numeric" })}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-right text-[10px] text-zinc-500">km per week</p>
      </section>

      <section className="card">
        <h2 className="label mb-1">Recent</h2>
        {acts.length === 0 ? (
          <p className="py-2 text-zinc-400">No sessions yet.</p>
        ) : (
          <div className="divide-y divide-white/5">
            {acts.slice(0, 8).map((a) => <ActivityRow key={a.id} a={a} />)}
          </div>
        )}
      </section>
    </Shell>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="card">
      <p className="label">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-sm text-zinc-400">{sub}</p>
    </div>
  );
}
