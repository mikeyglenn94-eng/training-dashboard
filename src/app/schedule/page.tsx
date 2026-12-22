import { syncUpTo } from "@/lib/background";
import SyncRefresh from "@/components/SyncRefresh";
import Shell from "@/components/Shell";
import Calendar, { type CalActivity, type CalPlanned, type View } from "@/components/Calendar";
import { activitiesBetween, completion, plannedBetween, withWods } from "@/lib/data";
import { addDays, addMonths, diffDays, isDay, label, monthStart, today, weekStart } from "@/lib/dates";
import { duration } from "@/lib/dates";
import { km } from "@/lib/sports";
import { syncIfStale } from "@/lib/strava";
import Link from "@/components/AppLink";
import { blockLabel } from "@/lib/planner";

export const metadata = { title: "Schedule" };

export default async function Schedule({ searchParams }: PageProps<"/schedule">) {
  const sp = await searchParams;
  const view: View = sp.view === "day" || sp.view === "month" ? sp.view : "week";
  const now = today();
  const date = isDay(sp.date) ? sp.date : now;
  const syncing = await syncUpTo(() => syncIfStale());

  let days: string[];
  let title: string;
  let prev: string;
  let next: string;
  if (view === "day") {
    days = [date];
    title = date === now ? "Today" : label(date, { weekday: "long", day: "numeric", month: "short" });
    prev = addDays(date, -1);
    next = addDays(date, 1);
  } else if (view === "week") {
    const mon = weekStart(date);
    days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
    title = mon === weekStart(now) ? "This week" : `${label(mon, { day: "numeric", month: "short" })} to ${label(days[6], { day: "numeric", month: "short" })}`;
    prev = addDays(mon, -7);
    next = addDays(mon, 7);
  } else {
    const first = monthStart(date);
    const start = weekStart(first);
    const nextMonth = addMonths(first, 1);
    const weeks = Math.ceil(diffDays(start, nextMonth) / 7);
    days = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
    title = label(first, { month: "long", year: "numeric" });
    prev = addMonths(first, -1);
    next = nextMonth;
  }

  // Day view also needs the rest of its week for the week strip.
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart(date), i));
  const from = days[0] < week[0] ? days[0] : week[0];
  const to = days[days.length - 1] > week[6] ? days[days.length - 1] : week[6];
  const [planned, synced, block] = await Promise.all([plannedBetween(from, to), activitiesBetween(from, to), blockLabel(view === "month" ? now : date)]);
  const acts = withWods(synced, planned, now);

  const calPlanned: CalPlanned[] = planned.map((p) => ({ ...p, ...completion(p, acts) }));
  const calActs: CalActivity[] = acts
    .filter((a) => !planned.some((p) => p.day === a.day && (p.kind === a.kind || p.kind === "other")))
    .map((a) => ({
      id: a.id,
      day: a.day,
      kind: a.kind,
      name: a.name,
      detail: [a.distance_m ? `${km(a.distance_m)} km` : "", a.moving_s ? duration(a.moving_s) : ""].filter(Boolean).join(" · "),
    }));

  return (
    <Shell
      help="schedule"
      title={title}
      subtitle={block ?? "Training schedule"}
      action={
        <Link href={view === "week" && weekStart(date) > weekStart(now) ? `/plan?week=${weekStart(date)}` : "/plan"} className="pb-1 text-sm font-medium text-lime-400">
          Plan a week ›
        </Link>
      }
    >
      {syncing && <SyncRefresh />}
      <Calendar
        view={view}
        date={date}
        days={days}
        week={week}
        month={view === "month" ? monthStart(date).slice(0, 7) : null}
        today={now}
        prev={prev}
        next={next}
        planned={calPlanned}
        acts={calActs}
      />
    </Shell>
  );
}
