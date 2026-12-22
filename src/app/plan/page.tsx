import Shell from "@/components/Shell";
import PlanBoard from "@/components/plan/PlanBoard";
import { activitiesBetween, plannedBetween } from "@/lib/data";
import { addDays, isDay, label, today, weekStart } from "@/lib/dates";
import { currentBoard, listBoards } from "@/lib/board";
import { blockAt, draftsBetween, listTemplates, seedTemplates, weekTitle } from "@/lib/planner";
import type { PlanItem } from "@/lib/planner-core";

export const metadata = { title: "Plan" };

/**
 * Plan a week: the coach's runs that are already in, next to the week's lifting drafted from the
 * Block tab. Drag sessions between days, then Publish to put the drafts on the calendar.
 */
export default async function PlanPage({ searchParams }: PageProps<"/plan">) {
  const sp = await searchParams;
  const now = today();
  // Next week by default: that's the one being planned.
  const monday = isDay(sp.week) ? weekStart(sp.week) : addDays(weekStart(now), 7);
  const sunday = addDays(monday, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const lastMonday = addDays(monday, -7);

  let templates = await listTemplates();
  if (!templates.length) {
    // First visit: make the saved sessions from recent weeks of planned lifting.
    if (await seedTemplates(await currentBoard(), monday)) templates = await listTemplates();
  }

  const [planned, drafts, boards, lastPlanned, lastActs, nextMonday] = await Promise.all([
    plannedBetween(monday, sunday),
    draftsBetween(monday, sunday),
    listBoards(),
    plannedBetween(lastMonday, addDays(lastMonday, 6)),
    activitiesBetween(lastMonday, addDays(lastMonday, 6)),
    plannedBetween(addDays(monday, 7), addDays(monday, 7)),
  ]);
  const at = blockAt(boards, monday);
  const items: PlanItem[] = [...planned.map((p) => ({ ...p, draft: false })), ...drafts];
  const lastWeekKm = lastActs.filter((a) => a.kind === "run" && a.source === "strava").reduce((t, a) => t + a.distance_m, 0) / 1000;
  const lastPlannedKm = lastPlanned.length;

  const thisMonday = weekStart(now);
  const which = monday === thisMonday ? "This week" : monday === addDays(thisMonday, 7) ? "Next week" : monday < thisMonday ? "Past week" : "Later week";

  return (
    <Shell help="plan" title={`Plan · ${which}`} subtitle={`${weekTitle(monday)}${at ? ` · ${at.name} · Week ${at.week} of ${at.weeks}` : ""}`} wide>
      <PlanBoard
        key={monday}
        monday={monday}
        today={now}
        days={days.map((d) => ({ day: d, name: label(d, { weekday: "short" }), date: label(d, { day: "numeric", month: "short" }) }))}
        items={items}
        templates={templates}
        block={at ? { id: at.board.id, name: at.name, week: at.week, weeks: at.weeks, startDay: at.board.startDay, lifts: at.board.lifts.map((l) => ({ id: l.id, name: l.name, cells: l.cells })) } : null}
        lifts={(at?.board ?? boards[0])?.lifts.map((l) => ({ id: l.id, name: l.name })) ?? []}
        lastWeek={{ km: lastWeekKm, planned: lastPlannedKm }}
        nextMonday={nextMonday.map((p) => ({ ...p, draft: false }))}
        prev={addDays(monday, -7)}
        next={addDays(monday, 7)}
      />
    </Shell>
  );
}
