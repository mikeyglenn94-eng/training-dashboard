import Link from "@/components/AppLink";
import { notFound, redirect } from "next/navigation";
import Shell from "@/components/Shell";
import StrengthForm from "@/components/StrengthForm";
import PlanEditButton from "@/components/PlanEditButton";
import { sql } from "@/lib/db";
import { scheduleBack } from "@/lib/back";
import { activitiesBetween, exerciseNames, lastSets, type Exercise } from "@/lib/data";
import { label } from "@/lib/dates";
import { parsePlan } from "@/lib/plan";
import { boardHintsFor } from "@/lib/board";
import type { Kind } from "@/lib/sports";
import { uid } from "@/lib/user";
import ScoreCard from "@/components/ScoreCard";
import { planScoreNow, scoresFor } from "@/lib/score";

export const metadata = { title: "Session" };

export default async function SessionPage({ params, searchParams }: PageProps<"/session/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const n = Number(id);
  if (!Number.isInteger(n)) notFound();
  const [p] = await sql("SELECT * FROM planned WHERE id = $1 AND user_id = $2", [n, await uid()]);
  // Already deleted (e.g. a stale tab): just go to the calendar.
  if (!p) redirect(scheduleBack(sp.back, ""));
  const back = scheduleBack(sp.back, p.day);
  if (p.kind !== "strength") redirect(`/run/${n}${sp.back ? `?back=${encodeURIComponent(String(sp.back))}` : ""}`);

  const [[log], names, last, dayActs] = await Promise.all([
    sql("SELECT * FROM strength_sessions WHERE planned_id = $1 AND user_id = $2 ORDER BY id DESC LIMIT 1", [n, await uid()]),
    exerciseNames(),
    lastSets(),
    activitiesBetween(p.day, p.day),
  ]);
  const strain = dayActs.find((a) => a.source === "manual" && a.plannedId === n)?.strain ?? null;
  const blockPlan = await boardHintsFor(p.day, [...names, ...parsePlan(p.notes).map((x) => x.name)]);
  const logged = log
    ? {
        id: log.id as number,
        notes: log.notes as string,
        exercises: (typeof log.exercises === "string" ? JSON.parse(log.exercises) : log.exercises) as Exercise[],
        skipped: (log.skipped ?? []) as string[],
        order: (log.ex_order ?? []) as string[],
        // null = never saved from the logger, so the plan's supersets apply
        groups: (log.ex_groups ?? null) as Record<string, string> | null,
      }
    : undefined;

  const key = `p${p.id}`;
  const [plan, mine] = logged
    ? await Promise.all([planScoreNow({ id: p.id, day: p.day, kind: "strength", title: p.title, notes: p.notes }), scoresFor([key])])
    : [null, {} as Awaited<ReturnType<typeof scoresFor>>];

  return (
    <Shell
      help="session"
      title={p.title}
      subtitle={`${label(p.day, { weekday: "long", day: "numeric", month: "short" })}${logged ? " · Logged" : ""}${strain != null ? ` · Strain ${strain.toFixed(1)}` : ""}`}
      action={<Link href={back} className="pb-1 text-sm text-zinc-400">Back</Link>}
    >
      <div className="mb-3 flex justify-end">
        <PlanEditButton back={back} plan={{ id: p.id, day: p.day, kind: p.kind as Kind, title: p.title, notes: p.notes }} />
      </div>
      <StrengthForm
        key={p.notes + (logged?.id ?? "")}
        logged={logged}
        plan={parsePlan(p.notes)}
        plannedId={p.id}
        title={p.title}
        day={p.day}
        back={back}
        names={names}
        last={last}
        blockPlan={blockPlan}
      />
      {logged && (
        <div className="mt-4">
          <ScoreCard sessionKey={key} day={p.day} kind="strength" initial={mine[key] ?? null} plan={plan} />
        </div>
      )}
    </Shell>
  );
}
