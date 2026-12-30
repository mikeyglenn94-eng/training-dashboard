import { syncUpTo } from "@/lib/background";
import SyncRefresh from "@/components/SyncRefresh";
import Link from "@/components/AppLink";
import { notFound, redirect } from "next/navigation";
import Shell from "@/components/Shell";
import PlanEditButton from "@/components/PlanEditButton";
import { sql } from "@/lib/db";
import { activitiesBetween, plannedBetween, withWods } from "@/lib/data";
import { scheduleBack } from "@/lib/back";
import { duration, label, today } from "@/lib/dates";
import { plannedKm, secToPace } from "@/lib/running";
import { checkBreakdown, isStructured, parsePlanParts, splitRun, type Part } from "@/lib/workout";
import { km, sportToKind, type Kind } from "@/lib/sports";
import { activityCalories, activityStream, syncIfStale } from "@/lib/strava";
import { whoopWorkout } from "@/lib/whoop";
import HrZones from "@/components/HrZones";
import { uid } from "@/lib/user";
import ScoreCard from "@/components/ScoreCard";
import { planScoreNow, scoresFor } from "@/lib/score";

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

  const syncing = await syncUpTo(() => syncIfStale());
  const rows = await sql("SELECT * FROM activities WHERE day = $1 AND user_id = $2 ORDER BY start_epoch", [p.day, await uid()]);
  const runs = rows.filter((r) => sportToKind(r.sport) === p.kind);
  const planParts = parsePlanParts(String(p.notes));
  const structured = isStructured(planParts);
  const planKm = plannedKm(p.title, p.notes);
  const lines = String(p.notes).split("\n").map((l) => l.trim()).filter(Boolean);

  const dayActs = new Map((await activitiesBetween(p.day, p.day)).map((a) => [a.id, a]));
  const details = await Promise.all(
    runs.map(async (r) => {
      const whoopId = dayActs.get(`s${r.id}`)?.whoopId;
      const [stream, kcal, whoop] = await Promise.all([structured ? activityStream(r.id) : null, activityCalories(r.id), whoopId ? whoopWorkout(whoopId) : null]);
      // Only the run that holds the workout gets split (a short jog to the gym on the same day doesn't).
      const parts = stream && r.distance_m >= 1500 ? splitRun(planParts, stream) : [];
      return { r, parts, warnings: parts.length ? checkBreakdown(planParts, parts, r.distance_m) : [], kcal, whoop };
    }),
  );

  const scorable = p.kind === "run" && details.length > 0;
  const key = `p${p.id}`;
  const [plan, mine] = scorable
    ? await Promise.all([planScoreNow({ id: p.id, day: p.day, kind: p.kind, title: p.title, notes: p.notes }), scoresFor([key])])
    : [null, {} as Awaited<ReturnType<typeof scoresFor>>];

  return (
    <Shell
      help="run"
      title={p.title}
      subtitle={label(p.day, { weekday: "long", day: "numeric", month: "short" })}
      action={<Link href={back} className="pb-1 text-sm text-zinc-400">Back</Link>}
    >
      {syncing && <SyncRefresh />}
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
        details.map(({ r, parts, warnings, kcal, whoop }) => {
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

              {parts.length > 0 && <Breakdown parts={parts} warnings={warnings} />}

              {whoop && <HrZones zones={whoop.zones} />}
            </div>
          );
        })
      )}
      {scorable && <ScoreCard sessionKey={key} day={p.day} kind="run" initial={mine[key] ?? null} plan={plan} />}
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

/** The run split the way the plan is written: warm-up, each working part, cool-down. */
function Breakdown({ parts, warnings }: { parts: Part[]; warnings: string[] }) {
  const work = parts.filter((x) => x.type === "work");
  const workAvg = (k: "pace" | "hr") => {
    const v = work.map((x) => x[k]).filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  return (
    <section className="card">
      <h2 className="label mb-2">The workout</h2>
      <ul className="divide-y divide-white/5">
        {parts.map((x, i) => {
          const tone = toneOf(x.pace, x.target);
          return (
            <li key={i} className="py-2.5">
              <div className="flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className={`block font-medium ${x.type === "work" ? "text-zinc-100" : "text-zinc-400"}`}>{x.label}</span>
                <span className="block text-xs text-zinc-500">
                  {x.distance_m >= 1000 ? `${(x.distance_m / 1000).toFixed(2)} km` : `${Math.round(x.distance_m)} m`} · {clockTime(x.seconds)}
                  {x.target ? ` · target ${secToPace(x.target.lo)}${x.target.hi !== x.target.lo ? `-${secToPace(x.target.hi)}` : ""}/km` : ""}
                </span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                <span className={`block text-lg font-bold ${tone}`}>{x.pace != null ? `${secToPace(x.pace)}/km` : "-"}</span>
                <span className="block text-xs text-zinc-400">{x.hr != null ? `${Math.round(x.hr)} bpm` : "no HR"}</span>
              </span>
              </div>
              {x.splits && x.splits.length > 1 && (
                <ul className="mt-2 space-y-1 rounded-xl bg-white/5 px-3 py-2 text-sm tabular-nums">
                  {x.splits.map((k, n) => (
                    <li key={n} className="flex items-center justify-between gap-3">
                      <span className="text-zinc-400">{k.distance_m >= 950 ? `Km ${n + 1}` : `Last ${Math.round(k.distance_m)} m`}</span>
                      <span className="flex items-baseline gap-3">
                        <span className={`font-semibold ${toneOf(k.pace, x.target)}`}>{k.pace != null ? `${secToPace(k.pace)}/km` : "-"}</span>
                        <span className="w-16 text-right text-xs text-zinc-400">{k.hr != null ? `${Math.round(k.hr)} bpm` : ""}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {work.length > 1 && (
        <p className="mt-2 border-t border-white/5 pt-2 text-sm text-zinc-300">
          Working parts average <span className="font-semibold tabular-nums">{workAvg("pace") != null ? `${secToPace(workAvg("pace")!)}/km` : "-"}</span>
          {workAvg("hr") != null && (
            <>
              {" "}at <span className="font-semibold tabular-nums">{Math.round(workAvg("hr")!)} bpm</span>
            </>
          )}
          .
        </p>
      )}
      {warnings.length > 0 && (
        <div className="mt-3 rounded-xl bg-amber-400/10 px-3 py-2.5 text-sm text-amber-200">
          <p className="font-semibold">This breakdown may be off</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          <p className="mt-1 text-xs text-amber-200/70">Tell Claude which session it was and it can fix the split.</p>
        </div>
      )}
      <p className="mt-2 text-xs text-zinc-500">Green within 5s of the target, amber within 12s.</p>
    </section>
  );
}

/** Green within 5s of the target pace, amber within 12s, red beyond. */
function toneOf(pace: number | null, target: Part["target"]) {
  if (pace == null || !target) return "";
  const off = pace < target.lo ? pace - target.lo : pace > target.hi ? pace - target.hi : 0;
  return Math.abs(off) <= 5 ? "text-lime-400" : Math.abs(off) <= 12 ? "text-amber-400" : "text-rose-400";
}

const clockTime = (secs: number) => {
  const s = Math.round(secs);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
