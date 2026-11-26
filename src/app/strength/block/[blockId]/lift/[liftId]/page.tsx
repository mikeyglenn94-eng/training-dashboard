import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Shell from "@/components/Shell";
import LiftChart, { type ChartData } from "@/components/block/LiftChart";
import LiftPager from "@/components/block/LiftPager";
import PlanGrid from "@/components/block/PlanGrid";
import { blockSessions, blockSettings, currentWeek, getBlock, liftState } from "@/lib/blocks";
import {
  ROLE_LABEL,
  courseAt,
  feasibility,
  formatScheme,
  isTestWeek,
  nameKey,
  phaseIndex,
  plannedAll,
  plateText,
  platesOf,
  schemeFor,
  volume,
} from "@/lib/block";
import { addDays, label } from "@/lib/dates";
import { plannedBetween } from "@/lib/data";
import { parsePlan } from "@/lib/plan";
import { acceptRec, dismissRec } from "@/app/strength/actions";

export const metadata = { title: "Lift" };

const RATING: Record<string, string> = {
  conservative: "text-sky-300",
  moderate: "text-lime-400",
  aggressive: "text-amber-300",
  unrealistic: "text-rose-400",
};

export default async function LiftDetail({ params }: PageProps<"/strength/block/[blockId]/lift/[liftId]">) {
  const { blockId, liftId } = await params;
  const b = await getBlock(Number(blockId));
  if (!b) notFound();
  const idx = b.lifts.findIndex((l) => l.id === liftId);
  if (idx < 0) redirect(`/strength/block/${b.id}`);
  const l = b.lifts[idx];
  if (l.startE1RM == null || l.goalE1RM == null) redirect(`/strength/block/${b.id}/lift/${l.id}/edit`);

  const [sessions, s] = await Promise.all([blockSessions(b), blockSettings()]);
  const st = liftState(b, l, sessions[l.id] ?? [], s);
  const cw = currentWeek(b);
  const tw = Math.min(b.weeks, Math.max(1, cw));
  const all = plannedAll(l, b.weeks, s);
  const plates = platesOf(l, s);
  const feas = feasibility(l);
  const course = Array.from({ length: b.weeks }, (_, i) => courseAt(l, i + 1));
  const schemeLabel = (w: number) => (isTestWeek(l, w) ? "1RM test" : formatScheme(schemeFor(l, w)));
  const base = `/strength/block/${b.id}/lift`;
  const href = (i: number) => {
    const x = b.lifts[i];
    return x.startE1RM != null && x.goalE1RM != null ? `${base}/${x.id}` : `${base}/${x.id}/edit`;
  };

  // Phase bands for the chart: runs of weeks with the same scheme.
  const bands: ChartData["bands"] = [];
  for (let w = 1; w <= b.weeks; w++) {
    const lab = schemeLabel(w);
    const key = isTestWeek(l, w) ? "test" : String(phaseIndex(l, w));
    const last = bands[bands.length - 1] as (ChartData["bands"][number] & { key?: string }) | undefined;
    if (last && last.key === key) last.to = w;
    else bands.push({ from: w, to: w, label: lab, key } as ChartData["bands"][number]);
  }

  // Actual sets per slot per week: the best session that week (most volume).
  const bestOf = (w: number) =>
    st.sessions.filter((x) => x.week === w).sort((a, c) => volume(c.sets) - volume(a.sets))[0] ?? null;
  const rows = Math.max(0, ...all.map((x) => x.length));
  const chart: ChartData = {
    weeks: b.weeks,
    currentWeek: cw,
    bands,
    plannedSlots: Array.from({ length: rows }, (_, k) => all.map((wk) => wk[k]?.weight ?? null)),
    actualSlots: Array.from({ length: rows }, (_, k) => all.map((_, i) => bestOf(i + 1)?.sets[k]?.weight ?? null)),
    slotLabels: Array.from({ length: rows }, (_, k) => `Set ${k + 1}`),
    course,
    actualE1RM: st.weekly,
    volPlanned: all.map((wk) => volume(wk)),
    volActual: all.map((_, i) => {
      const ss = st.sessions.filter((x) => x.week === i + 1);
      return ss.length ? ss.reduce((t, x) => t + volume(x.sets), 0) : null;
    }),
  };

  // The schedule session this week that includes this lift, to log it there.
  const weekStartDay = addDays(b.startDay, (tw - 1) * 7);
  const planned = (await plannedBetween(weekStartDay, addDays(weekStartDay, 6))).filter(
    (p) => p.kind === "strength" && parsePlan(p.notes).some((e) => nameKey(e.name) === nameKey(l.name)),
  );
  const back = encodeURIComponent(`${base}/${l.id}`);
  const thisWeek = all[tw - 1];
  const logged = st.checks.filter((c) => c.session.week === tw);
  const lastLog = logged[logged.length - 1];

  return (
    <Shell
      title={l.name}
      subtitle={`${b.name} · ${cw === 0 ? "Not started" : `Week ${cw} of ${b.weeks}`}`}
      action={<Link href={`/strength/block/${b.id}`} className="pb-1 text-sm text-zinc-400">Overview</Link>}
    >
      <LiftPager
        prev={idx > 0 ? { href: href(idx - 1), name: b.lifts[idx - 1].name } : null}
        next={idx < b.lifts.length - 1 ? { href: href(idx + 1), name: b.lifts[idx + 1].name } : null}
        pos={`${idx + 1} of ${b.lifts.length}`}
      >
        <section className="card mb-3">
          <div className="grid grid-cols-3 gap-y-3 text-center">
            <Fig k="All-time" v={l.allTime1RM ? `${Math.round(l.allTime1RM)}` : "–"} />
            <Fig k="Start → goal" v={`${Math.round(l.startE1RM)} → ${Math.round(l.goalE1RM)}`} />
            <Fig k="Now e1RM" v={st.current != null ? `${Math.round(st.current)}` : "–"} />
            <Fig k={`Phase W${tw}`} v={schemeLabel(tw)} />
            <Fig k="Per week" v={feas ? `+${feas.kgPerWeek.toFixed(1)} kg` : "–"} />
            <Fig k="Rating" v={feas ? feas.rating[0].toUpperCase() + feas.rating.slice(1) : "–"} tone={feas ? RATING[feas.rating] : ""} />
          </div>
          {feas?.returning && <p className="mt-3 text-center text-xs text-zinc-400">Returning to your previous max.</p>}
          <div className="mt-3 flex justify-center">
            <Link href={`${base}/${l.id}/edit`} className="text-sm font-medium text-lime-400">✎ Edit setup</Link>
          </div>
        </section>
      </LiftPager>

      {st.rec && (
        <section className="card mb-3 border-amber-400/30 bg-amber-400/[0.06]">
          <p className="label text-amber-300">Suggestion · {st.rec.title}</p>
          <p className="mt-1.5 text-sm text-zinc-200">{st.rec.body}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {st.rec.actions.map((a) => (
              <form key={a.action} action={acceptRec} className="flex-1">
                <input type="hidden" name="blockId" value={b.id} />
                <input type="hidden" name="liftId" value={l.id} />
                <input type="hidden" name="recId" value={st.rec!.id} />
                <input type="hidden" name="action" value={a.action} />
                <button className="btn-primary w-full whitespace-nowrap px-3 py-2.5 text-sm">{a.label}</button>
              </form>
            ))}
            <form action={dismissRec}>
              <input type="hidden" name="blockId" value={b.id} />
              <input type="hidden" name="liftId" value={l.id} />
              <input type="hidden" name="recId" value={st.rec.id} />
              <button className="btn-ghost px-3 py-2.5 text-sm">Dismiss</button>
            </form>
          </div>
        </section>
      )}

      <section className="card mb-3">
        <LiftChart d={chart} />
      </section>

      <section className="card mb-3">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="label">{cw === 0 ? "Week 1" : `This week · W${tw}`}</h2>
          <span className="text-sm text-zinc-400">{schemeLabel(tw)} · e1RM {Math.round(course[tw - 1])}</span>
        </div>
        <ul className="divide-y divide-white/5">
          {thisWeek.map((p, i) => {
            const a = lastLog?.session.sets[i];
            const ok = a && a.weight != null && a.reps != null && a.weight >= p.weight - 0.01 && a.reps >= p.reps;
            return (
              <li key={i} className="py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="tabular-nums">
                    <span className="mr-2 text-xs text-zinc-500">{i + 1}</span>
                    <span className="text-lg font-semibold">{p.weight}</span>
                    <span className="text-zinc-400"> kg × {p.reps}</span>
                    {p.override && <span className="ml-1.5 text-xs text-amber-300">edited</span>}
                  </span>
                  {a ? (
                    <span className={`text-sm tabular-nums ${ok ? "text-lime-400" : "text-rose-300"}`}>
                      {ok ? "✓" : "✗"} {a.weight ?? "–"}×{a.reps ?? "–"}
                    </span>
                  ) : (
                    <span className="text-xs text-zinc-500">{ROLE_LABEL[p.role]}</span>
                  )}
                </div>
                <p className="text-xs text-zinc-500">{plateText(p.weight, s.bar, plates)}</p>
              </li>
            );
          })}
        </ul>
        {planned.length ? (
          <div className="mt-3 space-y-2">
            {planned.map((p) => (
              <Link key={p.id} href={`/session/${p.id}?back=${back}`} className="btn-primary w-full">
                Log in {p.title} · {label(p.day, { weekday: "short", day: "numeric" })}
              </Link>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-zinc-400">
            To log it, add “{l.name}” to a strength session in your Schedule this week. The planned weights show up there.
          </p>
        )}
      </section>

      <PlanGrid
        blockId={b.id}
        liftId={l.id}
        weeks={b.weeks}
        currentWeek={cw}
        phaseOf={Array.from({ length: b.weeks }, (_, i) => schemeLabel(i + 1))}
        sets={all}
        course={course}
        bar={s.bar}
        plates={plates}
      />
    </Shell>
  );
}

function Fig({ k, v, tone = "" }: { k: string; v: string; tone?: string }) {
  return (
    <div className="min-w-0 px-1">
      <p className="text-[10px] uppercase tracking-wider text-zinc-500">{k}</p>
      <p className={`truncate font-semibold tabular-nums ${tone}`}>{v}</p>
    </div>
  );
}
