import { syncUpTo } from "@/lib/background";
import SyncRefresh from "@/components/SyncRefresh";
import RefreshButton from "@/components/RefreshButton";
import Link from "@/components/AppLink";
import Shell from "@/components/Shell";
import ActivityRow from "@/components/ActivityRow";
import SheetTile from "@/components/SheetTile";
import { activitiesBetween, completion, plannedBetween, withWods, type Activity, type Planned } from "@/lib/data";
import { TZ, addDays, addMonths, diffDays, duration, isDay, label, monthStart, today, weekStart } from "@/lib/dates";
import { kindInfo, km } from "@/lib/sports";
import { stravaConnected, syncIfStale } from "@/lib/strava";
import Dismissable from "@/components/checkin/Dismissable";
import { getSetting } from "@/lib/db";
import { plannedKm } from "@/lib/running";
import RecoveryCard from "@/components/RecoveryCard";
import CheckinCard from "@/components/checkin/CheckinCard";
import { checkinFacts, checkinFor, getCheckinNote } from "@/lib/checkin";
import { syncWhoopIfStale, whoopConnected, whoopDays } from "@/lib/whoop";
import { blockLabel } from "@/lib/planner";
import { athleteDataReady } from "@/lib/athletedata";
import { foodDays, nutritionGoals, syncFoodIfStale, FULL_DAY_KCAL, type FoodDay } from "@/lib/food";
import { refreshPlanScores, unscored, type ToScore } from "@/lib/score";
import ScoreCard from "@/components/ScoreCard";
import ScoreDone from "@/components/ScoreDone";

type Range = "week" | "month";

/** Totals for one period, counting only days up to `upTo` (so a part-week compares fairly). */
function totals(acts: Activity[], planned: Planned[], from: string, upTo: string) {
  const inRange = acts.filter((a) => a.day >= from && a.day <= upTo);
  const cardio = inRange.filter((a) => a.source !== "manual" && a.kind !== "strength");
  const runs = cardio.filter((a) => a.kind === "run");
  const plan = planned.filter((p) => p.day >= from && p.day <= upTo);
  return {
    runKm: runs.reduce((t, a) => t + a.distance_m, 0) / 1000,
    runs: runs.length,
    runTime: runs.reduce((t, a) => t + a.moving_s, 0),
    cardioTime: cardio.reduce((t, a) => t + a.moving_s, 0),
    lifts: inRange.filter((a) => a.kind === "strength").length,
    activeDays: new Set(inRange.map((a) => a.day)).size,
    planDone: plan.filter((p) => completion(p, inRange).status !== "none").length, // partly done counts
    planTotal: plan.length,
  };
}

export default async function Home({ searchParams }: PageProps<"/">) {
  const syncing = await syncUpTo(() => Promise.all([syncIfStale(), syncWhoopIfStale(), syncFoodIfStale()]).finally(() => refreshPlanScores()));
  const sp = await searchParams;
  const range: Range = sp.range === "month" ? "month" : "week";
  // ?date=YYYY-MM-DD shows Home as it was at the end of a past day (‹ › next to the greeting).
  const real = today();
  const past = isDay(sp.date) && sp.date < real ? sp.date : null;
  const day = past ?? real;
  const dateQ = past ? `date=${past}` : "";

  // This period, and the whole of the one before it for comparison.
  const start = range === "week" ? weekStart(day) : monthStart(day);
  const end = range === "week" ? addDays(start, 6) : addDays(addMonths(start, 1), -1);
  const prevStart = range === "week" ? addDays(start, -7) : addMonths(start, -1);
  const prevEnd = addDays(start, -1);
  const periodDays = diffDays(start, end) + 1;
  const prevName = range === "week" ? "last week" : "last month";

  const chartStart = range === "week" ? addDays(start, -7 * 7) : addMonths(start, -5);
  const foodOn = await athleteDataReady();
  const [synced, planned, connected, targetSetting, whoopOn, recovery, block, food, goals] = await Promise.all([
    activitiesBetween([chartStart, prevStart].sort()[0], end),
    plannedBetween(prevStart, end),
    stravaConnected(),
    getSetting("weekly_km_target"),
    whoopConnected(),
    whoopDays(addDays(day, -13)),
    blockLabel(day),
    foodOn ? foodDays(prevStart, end) : Promise.resolve([] as FoodDay[]),
    foodOn ? nutritionGoals() : Promise.resolve([]),
  ]);
  const toScore = past ? [] : await unscored();
  const acts = withWods(past ? synced.filter((a) => a.day <= day) : synced, planned, day);
  // ?checkin=mid or ?checkin=wrap shows one on any day (this week's, or last week's wrap-up before Sunday).
  const forced = sp.checkin === "mid" ? { kind: "mid" as const, week: weekStart(day) } : sp.checkin === "wrap" ? checkinFor(day)?.kind === "wrap" ? checkinFor(day) : { kind: "wrap" as const, week: addDays(weekStart(day), -7) } : null;
  const check = forced ?? checkinFor(day);
  const [checkFacts, checkNote] = check
    ? await Promise.all([checkinFacts(check.kind, check.week, day), getCheckinNote(check.kind, check.week, day)])
    : [null, null];

  const now = totals(acts, planned, start, end);
  const before = totals(acts, planned, prevStart, prevEnd);
  const current = planned.filter((p) => p.day >= start);
  const periodActs = acts.filter((a) => a.day >= start && a.day <= end);

  // The target is the planned runs added up, week by week. A week with no planned distances
  // (e.g. past the two weeks the coach has written) uses the weekly target from Settings.
  const weekly = targetSetting ? Number(targetSetting) : 0;
  let target = 0;
  let fromPlan = false;
  let fromSetting = false;
  for (let s = start; s <= end; s = addDays(weekStart(s), 7)) {
    const e = [addDays(weekStart(s), 6), end].sort()[0];
    const planKm = current
      .filter((p) => p.kind === "run" && p.day >= s && p.day <= e)
      .reduce((t, p) => t + (plannedKm(p.title, p.notes) ?? 0), 0);
    if (planKm > 0) {
      target += planKm;
      fromPlan = true;
    } else if (weekly > 0) {
      target += (weekly * (diffDays(s, e) + 1)) / 7;
      fromSetting = true;
    }
  }
  const targetFrom = fromPlan && fromSetting ? "planned runs + your weekly target" : fromPlan ? "planned runs" : "your weekly target";

  const withDate = (href: string) => (dateQ ? `${href}${href.includes("?") ? "&" : "?"}${dateQ}` : href);
  const homeHref = withDate(range === "week" ? "/" : "/?range=month");
  const remaining = current
    .map((p) => ({ p, c: completion(p, periodActs) }))
    // Partly done on a past day counts as done, so it drops off; today's can still be finished.
    .filter(({ p, c }) => c.status === "none" || (c.status === "partial" && p.day >= day))
    .map(({ p, c }) => ({ ...p, pct: c.pct }))
    .map((p) => {
      const back = `back=${encodeURIComponent(homeHref)}`;
      return {
        id: p.id,
        day: p.day,
        dayLabel: p.day === day ? "Today" : label(p.day, { weekday: "short", day: "numeric", month: "short" }),
        kind: p.kind,
        title: p.title,
        detail: p.notes.split("\n")[0] ?? "",
        href:
          p.kind === "strength"
            ? `/session/${p.id}?${back}`
            : ["run", "ride", "swim"].includes(p.kind)
              ? `/run/${p.id}?${back}`
              : `/schedule?view=day&date=${p.day}`,
        missed: p.day < day,
        pct: p.pct,
      };
    });

  // Cardio this period, newest first, with a total per type (Run, Ride, Workout...).
  const cardioActs = periodActs.filter((a) => a.source !== "manual" && a.kind !== "strength");
  const cardioTypes = Object.values(
    cardioActs.reduce<Record<string, { name: string; dot: string; count: number; meters: number; seconds: number }>>((acc, a) => {
      const name = a.kind === "other" ? a.sport.replace(/([a-z])([A-Z])/g, "$1 $2") : kindInfo(a.kind).label;
      const t = (acc[name] ??= { name, dot: kindInfo(a.kind).dot, count: 0, meters: 0, seconds: 0 });
      t.count += 1;
      t.meters += a.distance_m;
      t.seconds += a.moving_s;
      return acc;
    }, {}),
  ).sort((x, y) => y.seconds - x.seconds);

  // Km chart: last 8 weeks, or last 6 months.
  const bars = Array.from({ length: range === "week" ? 8 : 6 }, (_, i) => {
    const s = range === "week" ? addDays(chartStart, i * 7) : addMonths(chartStart, i);
    const e = range === "week" ? addDays(s, 6) : addDays(addMonths(s, 1), -1);
    const inBar = acts.filter((a) => a.day >= s && a.day <= e && a.source === "strava" && a.kind === "run");
    return {
      start: s,
      meters: inBar.reduce((t, a) => t + a.distance_m, 0),
      label: range === "week" ? label(s, { day: "numeric", month: "numeric" }) : label(s, { month: "short" }),
    };
  });
  const maxM = Math.max(...bars.map((w) => w.meters), 1);

  // Food: days logged so far this period (today only counts once it's a whole day), and
  // nutrition score (0–10) averaged over the whole logged days.
  const foodStats = (from: string, upTo: string) => {
    const days = food.filter((f) => f.day >= from && f.day <= upTo && (f.day < day || f.status === "logged"));
    const logged = days.filter((f) => f.status === "logged");
    const scores = logged.map((f) => f.quality?.score).filter((v): v is number => v != null);
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    return {
      days: days.length,
      logged: logged.length,
      partly: days.filter((f) => f.status === "partly").length,
      quality: avg(scores),
      scored: scores.length,
      kcal: avg(logged.map((f) => f.kcal)),
    };
  };
  const foodNow = foodStats(start, [end, day].sort()[0]);
  const foodBefore = foodStats(prevStart, prevEnd);
  const foodList = food.filter((f) => f.day >= start && f.day <= day).reverse();
  const qualityText = (f: ReturnType<typeof foodStats>) => (f.quality != null ? `${f.quality.toFixed(1)}/10` : "–");

  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: TZ }).format(new Date()));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const rangeQ = range === "month" ? "range=month" : "";
  const dayHref = (d: string) => `/?${[rangeQ, d < real ? `date=${d}` : ""].filter(Boolean).join("&")}`.replace(/\?$/, "");
  const thisName = range === "week" ? "this week" : "this month";

  return (
    <Shell
      help="home"
      title={greeting}
      subtitle={[label(day, { weekday: "long", day: "numeric", month: "long" }), block].filter(Boolean).join(" · ")}
      action={
        <div className="flex items-center pb-1 text-lg">
          {!past && (connected || whoopOn) && <RefreshButton />}
          <Link href={dayHref(addDays(day, -1))} replace aria-label="Previous day" className="rounded-lg px-2.5 py-1 text-zinc-400 active:bg-white/10">‹</Link>
          {past && <Link href={dayHref(addDays(day, 1))} replace aria-label="Next day" className="rounded-lg px-2.5 py-1 text-zinc-400 active:bg-white/10">›</Link>}
        </div>
      }
    >
      {syncing && <SyncRefresh />}
      {/* Phone: one column in this order (order-1 … order-7). Big screen: two columns, the day on the
          left (rings, check-in, recent) and the week's numbers on the right. */}
      <div className="flex flex-col lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      <div className="contents lg:block">
      <div className="order-1">
      {/* Without WHOOP the rings would always be empty, so they only show once it's connected. */}
      {whoopOn && <RecoveryCard days={recovery} day={day} connected />}
      </div>
      <div className="order-2">
      {/* Nothing planned or done that week (e.g. a brand-new account): no check-in. */}
      {checkFacts && (checkFacts.planned > 0 || checkFacts.runs > 0 || checkFacts.lifts > 0 || checkFacts.other > 0) && <CheckinCard f={checkFacts} note={checkNote} day={day} past={!!past} />}
      {toScore.length > 0 && <ScoreList items={toScore} />}
      </div>
      <div className="order-3">

      {!past && (!connected || !whoopOn) && (
        <Dismissable id={`connect-apps:${connected ? 1 : 0}${whoopOn ? 1 : 0}`} label="Hide this">
          <Link href="/settings#apps" className="card mb-4 block border-lime-400/20 pr-10">
            <span className="block font-semibold text-lime-300">{!connected && !whoopOn ? "Connect Strava or WHOOP (optional)" : !connected ? "Connect Strava (optional)" : "Connect WHOOP (optional)"}</span>
            <span className="text-sm text-zinc-300">
              {!connected ? "Strava pulls in your runs and rides automatically. " : ""}
              {!whoopOn ? "WHOOP adds sleep, recovery and strain. " : ""}
              Everything else works without them. Steps in Settings →
            </span>
          </Link>
        </Dismissable>
      )}

      </div>
      <div className="order-7">
        <RecentSessions acts={acts} />
      </div>
      </div>
      <div className="contents lg:block">
      <div className="order-4 mb-4 grid grid-cols-2 rounded-xl bg-zinc-900 p-1 text-sm font-medium">
        {(["week", "month"] as const).map((r) => (
          <Link
            key={r}
            href={withDate(r === "week" ? "/" : "/?range=month")}
            replace
            className={`rounded-lg py-2 text-center ${range === r ? "bg-zinc-700 text-zinc-50" : "text-zinc-400"}`}
          >
            {r === "week" ? "This week" : "This month"}
          </Link>
        ))}
      </div>

      <section className="order-5 mb-4 grid grid-cols-2 gap-3">
        <div className="card col-span-2">
          <div className="flex items-end justify-between">
            <div>
              <p className="label">Running {thisName}</p>
              <p className="mt-1 text-4xl font-bold tabular-nums">
                {km(now.runKm * 1000)}
                <span className="ml-1 text-xl font-semibold text-zinc-400">{target > 0 ? `of ${Math.round(target * 10) / 10} km` : "km"}</span>
              </p>
              <Prev name={prevName}>{km(before.runKm * 1000)} km</Prev>
            </div>
            <p className="pb-1 text-right text-sm text-zinc-400">
              {now.runs} {now.runs === 1 ? "run" : "runs"}
              <br />
              {duration(now.runTime)}
            </p>
          </div>
          {target > 0 && (
            <>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-zinc-800">
                <div className="h-full rounded-full bg-lime-400" style={{ width: `${Math.min((now.runKm / target) * 100, 100)}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-zinc-500">
                {now.runKm >= target ? "Target hit." : `${(Math.round((target - now.runKm) * 10) / 10).toFixed(1)} km to go`} · {targetFrom}
              </p>
            </>
          )}
        </div>
        <SheetTile
          label="Cardio time"
          value={duration(now.cardioTime)}
          sub="all cardio"
          delta={<Prev name={prevName}>{duration(before.cardioTime)}</Prev>}
          title={`Cardio ${thisName}`}
        >
          {cardioActs.length === 0 ? (
            <p className="py-4 text-zinc-400">No cardio yet {thisName}.</p>
          ) : (
            <>
              <p className="text-sm text-zinc-400">
                {duration(now.cardioTime)} in {cardioActs.length} {cardioActs.length === 1 ? "session" : "sessions"}
                {` · ${duration(before.cardioTime)} ${prevName}`}
              </p>
              <ul className="mt-3 space-y-2">
                {cardioTypes.map((t) => (
                  <li key={t.name} className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${t.dot}`} />
                    <span className="flex-1 font-medium">
                      {t.name} <span className="text-sm font-normal text-zinc-400">× {t.count}</span>
                    </span>
                    <span className="text-sm tabular-nums text-zinc-300">
                      {[t.meters > 0 ? `${km(t.meters)} km` : "", duration(t.seconds)].filter(Boolean).join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="label mb-1 mt-4">Sessions</p>
              <div className="divide-y divide-white/5">
                {cardioActs.map((a) => <ActivityRow key={a.id} a={a} />)}
              </div>
            </>
          )}
        </SheetTile>
        <Stat label="Lifts" value={String(now.lifts)} sub={now.lifts === 1 ? "session" : "sessions"}>
          <Prev name={prevName}>{before.lifts}</Prev>
        </Stat>
        <SheetTile
          label="Plan"
          value={current.length ? `${now.planDone}/${current.length}` : "None"}
          sub={`done ${thisName}`}
          delta={<Prev name={prevName}>{before.planTotal ? `${before.planDone}/${before.planTotal}` : "none"}</Prev>}
          title={`Left ${thisName}`}
        >
          {remaining.length === 0 ? (
            <p className="py-4 text-zinc-400">Nothing left. All done 🎉</p>
          ) : (
            <>
              <PlanGroup title="Coming up" items={remaining.filter((r) => !r.missed)} />
              <PlanGroup title="Not finished" items={remaining.filter((r) => r.missed)} />
            </>
          )}
        </SheetTile>
        <Stat label="Active days" value={String(now.activeDays)} sub={`of ${periodDays}`}>
          <Prev name={prevName}>{before.activeDays}</Prev>
        </Stat>
        {foodOn && (
          <>
            <SheetTile
              label="Food logged"
              value={`${foodNow.logged}/${foodNow.days}`}
              sub={foodNow.partly ? `days · ${foodNow.partly} partly` : "days"}
              delta={<Prev name={prevName}>{foodBefore.logged}/{foodBefore.days}</Prev>}
              title={`Food ${thisName}`}
            >
              <FoodSheet days={foodList} today={real} avg={foodNow} />
            </SheetTile>
            <SheetTile
              label="Nutrition score"
              value={qualityText(foodNow)}
              sub={!goals.length ? "add your goals" : foodNow.scored ? `avg of ${foodNow.scored} ${foodNow.scored === 1 ? "day" : "days"}` : "no full days yet"}
              delta={<Prev name={prevName}>{qualityText(foodBefore)}</Prev>}
              title={`Nutrition score ${thisName}`}
            >
              <QualitySheet days={foodList} today={real} hasGoals={goals.length > 0} />
            </SheetTile>
          </>
        )}
      </section>

      <section className="card order-6 mb-4">
        <h2 className="label mb-4">Km run, last {range === "week" ? "8 weeks" : "6 months"}</h2>
        <div className="flex h-32 items-end gap-2">
          {bars.map((w, i) => (
            <div key={w.start} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <span className="text-[10px] text-zinc-500">{w.meters ? Math.round(w.meters / 1000) : ""}</span>
              <div
                className={`w-full rounded-md ${i === bars.length - 1 ? "bg-lime-400" : "bg-zinc-700"}`}
                style={{ height: `${Math.max((w.meters / maxM) * 100, 3)}%` }}
              />
              <span className="text-[10px] text-zinc-500">{w.label}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-right text-[10px] text-zinc-500">km per {range}</p>
      </section>

      </div>
      </div>
    </Shell>
  );
}

function ScoreList({ items }: { items: ToScore[] }) {
  return (
    // Keyed by what's listed, so a new session brings the card back after Done.
    <ScoreDone key={items.map((i) => i.key).join()} keys={items.map((i) => i.key)}>
      <p className="mb-3 text-sm text-zinc-400">How did each one feel? This is what food, sleep and recovery get compared against.</p>
      <ul className="space-y-4">
        {items.map((i) => (
          <li key={i.key}>
            <div className="mb-2 flex items-baseline justify-between gap-3">
              {i.href ? (
                <Link href={`${i.href}?back=/`} className="min-w-0 truncate font-medium">{i.title} <span className="text-zinc-500">›</span></Link>
              ) : (
                <span className="min-w-0 truncate font-medium">{i.title}</span>
              )}
              <span className="shrink-0 text-xs text-zinc-500">{i.dayLabel}</span>
            </div>
            <ScoreCard sessionKey={i.key} day={i.day} kind={i.kind as "run" | "strength"} initial={null} compact />
          </li>
        ))}
      </ul>
    </ScoreDone>
  );
}

function RecentSessions({ acts }: { acts: Activity[] }) {
  return (
    <section className="card mb-4">
      <h2 className="label mb-1">Recent</h2>
      {acts.length === 0 ? (
        <p className="py-2 text-zinc-400">No sessions yet.</p>
      ) : (
        <div className="divide-y divide-white/5">
          {acts.slice(0, 8).map((a) => <ActivityRow key={a.id} a={a} />)}
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, sub, children }: { label: string; value: string; sub: string; children?: React.ReactNode }) {
  return (
    <div className="card">
      <p className="label">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-sm text-zinc-400">{sub}</p>
      {children}
    </div>
  );
}

/** "Last week: 32 km" — the whole of the previous week (or month). */
function Prev({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <p className="mt-1 text-xs tabular-nums text-zinc-500">
      {name[0].toUpperCase() + name.slice(1)}: <span className="text-zinc-300">{children}</span>
    </p>
  );
}

const MEALS = ["breakfast", "lunch", "dinner", "snack"];
const STATUS = {
  logged: { dot: "bg-lime-400", text: "Logged" },
  partly: { dot: "bg-amber-400", text: "Partly logged" },
  none: { dot: "bg-zinc-700", text: "Not logged" },
};

function FoodSheet({ days, today, avg }: { days: FoodDay[]; today: string; avg: { logged: number; kcal: number | null } }) {
  const r = (n: number) => Math.round(n).toLocaleString("en-GB");
  return (
    <>
      <p className="text-sm text-zinc-400">
        {avg.logged && avg.kcal != null
          ? `Average of ${avg.logged} logged ${avg.logged === 1 ? "day" : "days"}: ${r(avg.kcal)} kcal`
          : "No whole days logged yet."}
      </p>
      <ul className="mt-3 space-y-2">
        {days.map((d) => {
          const st = d.day === today && d.status !== "logged" && d.status !== "none" ? { ...STATUS.partly, text: "So far today" } : STATUS[d.status];
          const head = (
            <>
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${st.dot}`} />
              <span className="flex-1">
                <span className="font-medium">{d.day === today ? "Today" : label(d.day, { weekday: "short", day: "numeric", month: "short" })}</span>
                <span className="block text-xs text-zinc-500">{st.text}</span>
              </span>
              {d.status !== "none" && (
                <span className="text-right text-sm tabular-nums text-zinc-300">
                  {r(d.kcal)} kcal
                  {d.quality && <span className="block text-xs text-zinc-500">Nutrition {d.quality.score.toFixed(1)}</span>}
                </span>
              )}
            </>
          );
          return (
            <li key={d.day} className="rounded-xl bg-white/5">
              {d.items.length ? (
                <details>
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5">{head}</summary>
                  <div className="space-y-2 px-3 pb-3">
                    {[...MEALS, null].map((m) => {
                      const items = d.items.filter((i) => (m ? i.meal === m : !MEALS.includes(i.meal ?? "")));
                      if (!items.length) return null;
                      return (
                        <div key={m ?? "other"}>
                          <p className="label">{m ? (m === "snack" ? "Snacks" : m[0].toUpperCase() + m.slice(1)) : "Other"}</p>
                          {items.map((i, n) => (
                            <p key={n} className="flex gap-3 text-sm">
                              <span className="min-w-0 flex-1 truncate text-zinc-300">{i.name || "Food"}</span>
                              <span className="shrink-0 tabular-nums text-zinc-500">{i.kcal != null ? `${r(i.kcal)} kcal` : ""}</span>
                            </p>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </details>
              ) : (
                <div className="flex items-center gap-3 px-3 py-2.5">{head}</div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-zinc-500">
        From MyFitnessPal, about an hour after you log. A day counts as logged at {r(FULL_DAY_KCAL)} kcal or more across at least two meals. Tap a day to see the food.
      </p>
    </>
  );
}

/** Each fully logged day's nutrition score and what made it. */
function QualitySheet({ days, today, hasGoals }: { days: FoodDay[]; today: string; hasGoals: boolean }) {
  const scored = days.filter((d) => d.quality);
  return (
    <>
      {!hasGoals && (
        <p className="py-2 text-zinc-300">
          Add your calorie, protein and carb goals from MyFitnessPal and your days get scored against them. <Link href="/settings#nutrition" className="font-medium text-lime-400">Add goals ›</Link>
        </p>
      )}
      {hasGoals && scored.length === 0 && <p className="py-2 text-zinc-400">No scores yet. Log a full day in MyFitnessPal and it gets one.</p>}
      <ul className="space-y-2">
        {scored.map((d) => {
          const q = d.quality!;
          return (
            <li key={d.day} className="rounded-xl bg-white/5 px-3 py-2.5">
              <p className="flex items-baseline justify-between">
                <span className="font-medium">{d.day === today ? "Today" : label(d.day, { weekday: "short", day: "numeric", month: "short" })}</span>
                <span className={`text-lg font-bold tabular-nums ${q.score >= 7 ? "text-lime-400" : q.score >= 4 ? "text-amber-400" : "text-rose-400"}`}>
                  {q.score.toFixed(1)}
                </span>
              </p>
              {q.parts.map((x) => (
                <p key={x.label} className="flex gap-2 text-sm text-zinc-400">
                  <span className="w-24 shrink-0 text-zinc-300">{x.label}</span>
                  <span className="flex-1 tabular-nums">{x.text}</span>
                  <span className="tabular-nums">{x.points.toFixed(1)}</span>
                </p>
              ))}
              {q.worst && <p className="mt-1 truncate text-xs text-zinc-500">Biggest processed item: {q.worst}</p>}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-zinc-500">
        Out of 10, with 2.5 each for calories, protein and carbs against your goals, and for whole over processed food. Only fully logged days are scored.{" "}
        {hasGoals && <Link href="/settings#nutrition" className="text-lime-400">Change goals ›</Link>}
      </p>
    </>
  );
}

type PlanItem = { id: number; dayLabel: string; kind: string; title: string; detail: string; href: string; pct: number; missed: boolean };

function PlanGroup({ title, items }: { title: string; items: PlanItem[] }) {
  if (!items.length) return null;
  return (
    <div className="mt-3">
      <p className="label mb-1">{title}</p>
      <ul className="divide-y divide-white/5">
        {items.map((r) => (
          <li key={r.id}>
            <Link href={r.href} className="flex items-center gap-3 py-3 active:opacity-70">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${kindInfo(r.kind).dot}`} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{r.title}</p>
                {r.pct > 0 ? (
                  <p className="truncate text-sm text-amber-400">{Math.round(r.pct * 100)}% done</p>
                ) : r.missed ? (
                  <p className="truncate text-sm text-rose-400/80">Missed</p>
                ) : (
                  r.detail && <p className="truncate text-sm text-zinc-400">{r.detail}</p>
                )}
              </div>
              <span className={`shrink-0 text-xs text-zinc-500`}>{r.dayLabel}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
