import Link from "next/link";
import Shell from "@/components/Shell";
import { addPlanned, copyLastWeek, deletePlanned } from "../actions";
import { activitiesBetween, isDone, plannedBetween } from "@/lib/data";
import { addDays, isDay, label, today, weekStart } from "@/lib/dates";
import { KINDS, kindInfo, km } from "@/lib/sports";
import { syncIfStale } from "@/lib/strava";

export const metadata = { title: "Schedule" };

export default async function Schedule({ searchParams }: PageProps<"/schedule">) {
  const { week } = await searchParams;
  await syncIfStale();
  const now = today();
  const monday = weekStart(isDay(week) ? week : now);
  const sunday = addDays(monday, 6);
  const [planned, acts] = await Promise.all([plannedBetween(monday, sunday), activitiesBetween(monday, sunday)]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const isThisWeek = monday === weekStart(now);

  return (
    <Shell
      title={isThisWeek ? "This week" : label(monday, { day: "numeric", month: "short" }) + " to " + label(sunday, { day: "numeric", month: "short" })}
      subtitle="Training schedule"
      action={
        <div className="flex gap-2">
          <Link href={`/schedule?week=${addDays(monday, -7)}`} className="btn-ghost h-10 w-10 p-0" aria-label="Previous week">‹</Link>
          {!isThisWeek && <Link href="/schedule" className="btn-ghost h-10 px-3 text-sm">Today</Link>}
          <Link href={`/schedule?week=${addDays(monday, 7)}`} className="btn-ghost h-10 w-10 p-0" aria-label="Next week">›</Link>
        </div>
      }
    >
      <div className="space-y-2">
        {days.map((d) => {
          const p = planned.filter((x) => x.day === d);
          const done = acts.filter((a) => a.day === d);
          const extra = done.filter((a) => !p.some((x) => x.kind === a.kind || x.kind === "other"));
          return (
            <section key={d} className={`card py-3 ${d === now ? "border-lime-400/40" : ""}`}>
              <h2 className={`text-sm font-semibold ${d === now ? "text-lime-400" : "text-zinc-300"}`}>
                {label(d, { weekday: "long", day: "numeric", month: "short" })}
              </h2>
              {p.length === 0 && extra.length === 0 && <p className="mt-1 text-sm text-zinc-500">Rest</p>}
              <ul>
                {p.map((x) => {
                  const ok = isDone(x, acts);
                  const k = kindInfo(x.kind);
                  return (
                    <li key={x.id} className="flex items-center gap-3 pt-2">
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] ${ok ? "border-lime-400 bg-lime-400 text-zinc-950" : d < now ? "border-rose-500/60" : "border-zinc-600"}`}>
                        {ok ? "✓" : ""}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate">
                          <span className={`mr-1.5 text-xs font-medium ${k.color}`}>{k.label}</span>
                          {x.title !== k.label && x.title}
                        </p>
                        {x.notes && <p className="truncate text-sm text-zinc-400">{x.notes}</p>}
                      </div>
                      <form action={deletePlanned}>
                        <input type="hidden" name="id" value={x.id} />
                        <button className="px-2 text-lg text-zinc-600 active:text-rose-400" aria-label="Remove">×</button>
                      </form>
                    </li>
                  );
                })}
                {extra.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 pt-2 text-sm text-zinc-400">
                    <span className={`ml-1.5 h-2 w-2 shrink-0 rounded-full ${kindInfo(a.kind).dot}`} />
                    <span className="truncate">
                      {a.name}
                      {a.distance_m ? ` · ${km(a.distance_m)} km` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {planned.length === 0 && (
        <form action={copyLastWeek} className="mt-4">
          <input type="hidden" name="week" value={monday} />
          <button className="btn-ghost w-full">Copy last week&apos;s plan</button>
        </form>
      )}

      <section className="card mt-4">
        <h2 className="label mb-3">Add a session</h2>
        <form action={addPlanned} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <select name="day" defaultValue={days.includes(now) ? now : monday} className="input">
              {days.map((d) => (
                <option key={d} value={d}>{label(d, { weekday: "short", day: "numeric", month: "short" })}</option>
              ))}
            </select>
            <select name="kind" defaultValue="run" className="input">
              {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
            </select>
          </div>
          <input name="title" placeholder="e.g. 5 km easy, or Upper body" className="input" maxLength={200} />
          <input name="notes" placeholder="Notes (optional)" className="input" maxLength={1000} />
          <button className="btn-primary w-full">Add to plan</button>
        </form>
      </section>
    </Shell>
  );
}
