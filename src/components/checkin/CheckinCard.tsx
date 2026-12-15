import Link from "@/components/AppLink";
import CheckinNote from "./CheckinNote";
import Dismissable from "./Dismissable";
import { addDays, label, today } from "@/lib/dates";
import { kindInfo } from "@/lib/sports";
import type { CheckinFacts } from "@/lib/checkin";

const d = (day: string) => label(day, { weekday: "short", day: "numeric" });
const hm = (h: number) => `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, "0")}m`;

/** Home's mid-week check (Wed/Thu) or weekly wrap-up (Sun/Mon): the coach's note, the week in numbers, what's missed and what's next. */
export default function CheckinCard({ f, note, day, past }: { f: CheckinFacts; note: string | null; day?: string; past?: boolean }) {
  const now = day ?? today();
  const title = f.kind === "mid" ? "Mid-week check" : f.finished ? "Last week" : "Your week";
  const kmDiff = f.runKm - f.lastWeekKm;
  const rec = f.whoop?.recovery;
  const recDiff = rec != null && f.whoopLastWeek?.recovery != null ? rec - f.whoopLastWeek.recovery : null;
  return (
    <Dismissable id={`${f.kind}:${f.week}`}>
      <section className="card mb-4 border border-lime-400/20">
        <p className="label">{f.kind === "mid" ? "So far this week" : "Weekly wrap-up"}</p>
        <h2 className="mb-2.5 text-xl font-bold">
          {title} <span className="text-sm font-normal text-zinc-400">{label(f.week, { day: "numeric", month: "short" })} – {label(addDays(f.week, 6), { day: "numeric", month: "short" })}</span>
        </h2>

        <CheckinNote initial={note} kind={f.kind} week={f.week} past={past} />

        <div className="grid grid-cols-2 gap-2">
          <Stat name="Sessions" value={`${f.done} of ${f.planned}`} sub={[f.missed.length ? `${f.missed.length} missed` : f.done ? "none missed" : "", f.toCome.length ? `${f.toCome.length} to do` : "", f.partly ? `${f.partly} partly` : ""].filter(Boolean).join(" · ")} warn={f.missed.length > 0} />
          <Stat
            name="Running"
            value={`${f.runKm.toFixed(1)} km`}
            sub={f.kind === "mid" && f.planKm ? `of ${f.planKm.toFixed(1)} km planned` : f.lastWeekKm || f.runKm ? `${kmDiff >= 0 ? "▲" : "▼"} ${Math.abs(kmDiff).toFixed(1)} vs last week` : ""}
          />
          <Stat name="Lifting" value={`${f.lifts} ${f.lifts === 1 ? "session" : "sessions"}`} sub={f.sets ? `${f.sets} sets · ${f.liftedKg.toLocaleString("en-GB")} kg` : ""} />
          {f.whoop ? (
            <Stat
              name="Recovery"
              value={rec != null ? `${Math.round(rec)}%` : "–"}
              sub={[recDiff != null ? `${recDiff >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(recDiff))}%` : "", f.whoop.sleepH != null ? `sleep ${hm(f.whoop.sleepH)}` : ""].filter(Boolean).join(" · ")}
            />
          ) : (
            <Stat name="Other workouts" value={String(f.other)} sub="" />
          )}
        </div>

        {(f.bests.length > 0 || (f.kind === "wrap" && f.longestRun)) && (
          <ul className="mt-3 space-y-1 text-sm">
            {f.bests.map((b) => (
              <li key={b.lift} className="text-lime-400">
                New best: {b.lift} {b.weight} kg × {b.reps} <span className="text-zinc-500">(est. max {b.e1rm} kg)</span>
              </li>
            ))}
            {f.kind === "wrap" && f.longestRun && (
              <li className="text-zinc-300">
                Longest run: {f.longestRun.km.toFixed(1)} km on {d(f.longestRun.day)}
              </li>
            )}
          </ul>
        )}

        {f.missed.length > 0 && <List title="Missed" items={f.missed} tone="text-amber-400" />}
        {f.toCome.length > 0 && <List title={f.kind === "wrap" ? "Still to do today" : "Still to come"} items={f.toCome} now={now} />}
        {f.kind === "wrap" && f.nextWeek.length > 0 && <List title={f.finished ? "This week" : "Next week"} items={f.nextWeek} now={now} />}
      </section>
    </Dismissable>
  );
}

function Stat({ name, value, sub, warn }: { name: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div className="rounded-xl bg-white/5 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wider text-zinc-500">{name}</p>
      <p className="text-lg font-bold tabular-nums">{value}</p>
      <p className={`h-4 text-xs ${warn ? "text-amber-400" : "text-zinc-400"}`}>{sub}</p>
    </div>
  );
}

function List({ title, items, tone, now }: { title: string; items: { id: number; day: string; title: string; kind: string }[]; tone?: string; now?: string }) {
  return (
    <div className="mt-3">
      <p className={`mb-1 text-xs font-semibold uppercase tracking-wider ${tone ?? "text-zinc-400"}`}>{title}</p>
      <ul className="space-y-1">
        {items.map((s) => (
          <li key={s.id}>
            <Link href={`/${s.kind === "strength" ? "session" : "run"}/${s.id}?back=/`} className="flex items-center gap-2 text-sm">
              <span className={`h-2 w-2 shrink-0 rounded-full ${kindInfo(s.kind as never).dot}`} />
              <span className="w-14 shrink-0 text-zinc-500">{s.day === now ? "Today" : d(s.day)}</span>
              <span className="min-w-0 flex-1 truncate text-zinc-200">{s.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
