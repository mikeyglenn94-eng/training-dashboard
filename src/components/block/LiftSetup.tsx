"use client";

import { useState, useTransition } from "react";
import { saveLift } from "@/app/strength/actions";
import {
  FAMILIES,
  ROLE_LABEL,
  buildPhases,
  epley,
  feasibility,
  formatScheme,
  parseScheme,
  plannedAll,
  plateBreakdown,
  type BlockLift,
  type BlockSettings,
  type Family,
  type Phase,
  type Role,
  type SetSpec,
} from "@/lib/block";

const ROLE_CYCLE: Role[] = ["ascending", "top", "back-off", "straight"];
const RATING: Record<string, string> = {
  conservative: "text-sky-300",
  moderate: "text-lime-400",
  aggressive: "text-amber-300",
  unrealistic: "text-rose-400",
};

const n = (s: string) => {
  const v = parseFloat(s.replace(",", "."));
  return Number.isFinite(v) && v > 0 ? v : null;
};
const str = (v: number | null | undefined) => (v == null ? "" : String(v));

export default function LiftSetup({
  blockId,
  weeks,
  lift,
  settings,
  history,
}: {
  blockId: number;
  weeks: number;
  lift: BlockLift;
  settings: BlockSettings;
  history: { allTime: number; recent: number; recentDay: string; recentSets: string } | null;
}) {
  const first = lift.phases[0]?.scheme ?? parseScheme("5x5", "straight")!;
  const [name, setName] = useState(lift.name);
  const [allTime, setAllTime] = useState(str(lift.allTime1RM));
  const [startMode, setStartMode] = useState<BlockLift["startMode"]>(lift.startMode === "history" && !history ? "e1rm" : lift.startMode);
  const [startE1RM, setStartE1RM] = useState(str(lift.startE1RM));
  const [goal, setGoal] = useState(str(lift.goalE1RM));
  const [goalWeek, setGoalWeek] = useState(lift.goalWeek || weeks);
  const [family, setFamily] = useState<Family>(lift.family);
  const [schemeText, setSchemeText] = useState(formatScheme(first));
  const [roles, setRoles] = useState<Role[]>(first.map((x) => x.role));
  const [phasesOn, setPhasesOn] = useState(lift.phasesOn);
  const [phaseCount, setPhaseCount] = useState(lift.phasesOn ? Math.max(2, lift.phases.length) : 3);
  const [finalMode, setFinalMode] = useState(lift.finalWeekMode);
  const [anchors, setAnchors] = useState<string[]>(first.map((_, i) => str(lift.w1Anchors?.[i])));
  const [platesOn, setPlatesOn] = useState(!!lift.plates?.length);
  const [plates, setPlates] = useState((lift.plates?.length ? lift.plates : settings.plates).join(", "));
  // Hand-edited phase schemes; null = use the proposed ladder.
  const [custom, setCustom] = useState<(string | null)[]>(() => {
    const proposed = buildPhases(first, { family: lift.family, phasesOn: lift.phasesOn, finalWeekMode: lift.finalWeekMode, goalWeek: lift.goalWeek }, weeks, lift.phasesOn ? Math.max(2, lift.phases.length) : 1);
    return lift.phases.map((p, i) => (proposed[i] && formatScheme(proposed[i].scheme) === formatScheme(p.scheme) ? null : formatScheme(p.scheme)));
  });
  // Keep the saved phase weeks (e.g. after "advance phase") until the structure changes.
  const [keepWeeks, setKeepWeeks] = useState(true);
  const [pending, start] = useTransition();

  const parsed = parseScheme(schemeText, family);
  const startScheme: SetSpec[] | null = parsed ? parsed.map((x, i) => ({ reps: x.reps, role: roles.length === parsed.length ? roles[i] : x.role })) : null;
  const structural = (fn: () => void) => { fn(); setCustom([]); setKeepWeeks(false); };

  const derivedStart = (() => {
    if (startMode === "history") return history ? Math.round(history.recent * 10) / 10 : null;
    if (startMode === "anchors" && startScheme) {
      const vals = startScheme.map((x, i) => (n(anchors[i] ?? "") ? epley(n(anchors[i])!, x.reps) : 0));
      const best = Math.max(0, ...vals);
      return best > 0 ? Math.round(best * 10) / 10 : null;
    }
    return n(startE1RM);
  })();

  const draft: BlockLift | null = (() => {
    if (!startScheme) return null;
    const base = { family, phasesOn, finalWeekMode: finalMode, goalWeek };
    const proposed = buildPhases(startScheme, base, weeks, phasesOn ? phaseCount : 1);
    const phases: Phase[] = proposed.map((p, i) => {
      const txt = custom[i];
      const c = txt ? parseScheme(txt, family) : null;
      const scheme = c ? c.map((x, j) => ({ reps: x.reps, role: c.length === startScheme.length ? startScheme[j].role : x.role })) : p.scheme;
      const kept = keepWeeks && lift.phases.length === proposed.length ? lift.phases[i].weeks : p.weeks;
      return { weeks: kept, scheme: i === 0 ? startScheme : scheme };
    });
    const plateList = platesOn ? plates.split(/[\s,;]+/).map(n).filter((x): x is number => x != null) : null;
    return {
      ...lift,
      name: name.trim() || lift.name,
      allTime1RM: n(allTime),
      startMode,
      startE1RM: derivedStart,
      goalE1RM: n(goal),
      goalWeek,
      finalWeekMode: finalMode,
      family,
      phasesOn,
      phases,
      w1Anchors: startMode === "anchors" ? startScheme.map((_, i) => n(anchors[i] ?? "")) : null,
      plates: plateList?.length ? plateList : null,
      knots: [],
    };
  })();

  const feas = draft ? feasibility(draft) : null;
  const preview = draft && draft.startE1RM && draft.goalE1RM ? plannedAll(draft, weeks, settings) : null;
  const plateList = draft?.plates?.length ? draft.plates : settings.plates;

  const pickFamily = (f: Family) =>
    structural(() => {
      setFamily(f);
      const s = FAMILIES.find((x) => x.id === f)!.start;
      const p = parseScheme(s, f)!;
      setSchemeText(s.replace(/x/g, "×"));
      setRoles(p.map((x) => x.role));
      setAnchors(p.map(() => ""));
    });

  return (
    <div className="space-y-3 pb-4">
      <section className="card space-y-3">
        <label className="block text-sm text-zinc-400">
          Lift
          <input value={name} onChange={(e) => setName(e.target.value)} className="input mt-1" maxLength={80} />
        </label>
        <label className="block text-sm text-zinc-400">
          All-time best 1RM (kg)
          <input value={allTime} onChange={(e) => setAllTime(e.target.value)} inputMode="decimal" placeholder={history ? `Logged best ≈ ${Math.round(history.allTime)}` : "Optional"} className="input mt-1" />
        </label>
      </section>

      <section className="card space-y-3">
        <h2 className="label">Starting scheme</h2>
        <div className="flex flex-wrap gap-1.5">
          {FAMILIES.map((f) => (
            <button key={f.id} type="button" onClick={() => pickFamily(f.id)} className={`rounded-full px-3 py-1.5 text-sm ${family === f.id ? "bg-lime-400 font-semibold text-zinc-950" : "bg-white/5 text-zinc-300"}`}>
              {f.label}
            </button>
          ))}
        </div>
        <input
          value={schemeText}
          onChange={(e) =>
            structural(() => {
              setSchemeText(e.target.value);
              const p = parseScheme(e.target.value, family);
              if (p) {
                setRoles(p.map((x) => x.role));
                setAnchors((a) => p.map((_, i) => a[i] ?? ""));
              }
            })
          }
          placeholder="e.g. 10-8-6-4, 5x5 or 1x5+3x8"
          className="input font-semibold"
        />
        {!startScheme && <p className="text-sm text-rose-400">Write it like 10-8-6-4, 5x5 or 1x5+3x8.</p>}
        {startScheme && (
          <div>
            <p className="mb-1.5 text-xs text-zinc-500">Tap a set to change its role. Back-off sets always stay lighter than the top set.</p>
            <div className="flex flex-wrap gap-1.5">
              {startScheme.map((x, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => structural(() => setRoles(startScheme.map((y, j) => (j === i ? ROLE_CYCLE[(ROLE_CYCLE.indexOf(y.role) + 1) % ROLE_CYCLE.length] : y.role))))}
                  className={`rounded-lg px-2.5 py-1 text-center text-sm ${x.role === "top" ? "bg-lime-400/20 text-lime-300" : x.role === "back-off" ? "bg-sky-400/15 text-sky-300" : "bg-white/5 text-zinc-300"}`}
                >
                  <span className="font-semibold tabular-nums">{x.reps}</span>
                  <span className="block text-[10px]">{ROLE_LABEL[x.role]}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="card space-y-3">
        <h2 className="label">Start</h2>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/5 p-1 text-sm">
          {([
            ["e1rm", "e1RM"],
            ["anchors", "W1 weights"],
            ["history", "Last logged"],
          ] as const).map(([k, t]) => (
            <button key={k} type="button" disabled={k === "history" && !history} onClick={() => setStartMode(k)} className={`rounded-lg py-1.5 font-medium disabled:opacity-40 ${startMode === k ? "bg-zinc-800 text-zinc-100" : "text-zinc-400"}`}>
              {t}
            </button>
          ))}
        </div>
        {startMode === "e1rm" && (
          <label className="block text-sm text-zinc-400">
            Estimated 1RM now (kg)
            <input value={startE1RM} onChange={(e) => setStartE1RM(e.target.value)} inputMode="decimal" className="input mt-1" />
          </label>
        )}
        {startMode === "anchors" && startScheme && (
          <div className="space-y-2">
            <p className="text-sm text-zinc-400">Week 1 weight for each set. Later weeks keep the same feel as these.</p>
            {startScheme.map((x, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-24 shrink-0 text-sm text-zinc-400">Set {i + 1} · {x.reps} reps</span>
                <input value={anchors[i] ?? ""} onChange={(e) => setAnchors((a) => startScheme.map((_, j) => (j === i ? e.target.value : a[j] ?? "")))} inputMode="decimal" placeholder="kg" className="input py-2 text-center tabular-nums" />
              </div>
            ))}
          </div>
        )}
        {startMode === "history" && history && (
          <p className="text-sm text-zinc-400">
            Last logged ({history.recentDay}): {history.recentSets}
          </p>
        )}
        <p className="text-sm">
          Start e1RM: <span className="font-semibold tabular-nums">{derivedStart != null ? `${derivedStart} kg` : "–"}</span>
        </p>
      </section>

      <section className="card space-y-3">
        <h2 className="label">Goal</h2>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm text-zinc-400">
            Goal 1RM (kg)
            <input value={goal} onChange={(e) => setGoal(e.target.value)} inputMode="decimal" className="input mt-1" />
          </label>
          <label className="text-sm text-zinc-400">
            By week
            <select value={goalWeek} onChange={(e) => structural(() => setGoalWeek(Number(e.target.value)))} className="input mt-1">
              {Array.from({ length: weeks - 1 }, (_, i) => i + 2).map((w) => <option key={w} value={w}>Week {w}</option>)}
            </select>
          </label>
        </div>
        <div>
          <p className="mb-1.5 text-sm text-zinc-400">Week {goalWeek}</p>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/5 p-1 text-sm">
            {([
              ["train", "Train as planned"],
              ["test", "Test a 1RM"],
            ] as const).map(([k, t]) => (
              <button key={k} type="button" onClick={() => structural(() => setFinalMode(k))} className={`rounded-lg py-1.5 font-medium ${finalMode === k ? "bg-zinc-800 text-zinc-100" : "text-zinc-400"}`}>
                {t}
              </button>
            ))}
          </div>
        </div>
        {feas && (
          <p className="text-sm">
            <span className={`font-semibold capitalize ${RATING[feas.rating]}`}>{feas.rating}</span>
            <span className="text-zinc-400"> · {feas.kgPerWeek >= 0 ? "+" : ""}{feas.kgPerWeek.toFixed(1)} kg/week ({feas.pctPerWeek.toFixed(1)}%/week)</span>
            {feas.returning && <span className="block text-zinc-400">Returning to previous max.</span>}
          </p>
        )}
      </section>

      <section className="card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="label">Phases</h2>
          <button type="button" onClick={() => structural(() => setPhasesOn((p) => !p))} className={`rounded-full px-3 py-1 text-sm ${phasesOn ? "bg-lime-400/15 text-lime-400" : "bg-white/5 text-zinc-400"}`}>
            {phasesOn ? "On" : "Off · same scheme all block"}
          </button>
        </div>
        {phasesOn && (
          <div className="flex gap-1.5">
            {[2, 3, 4].map((c) => (
              <button key={c} type="button" onClick={() => structural(() => setPhaseCount(c))} className={`rounded-lg px-3 py-1 text-sm ${phaseCount === c ? "bg-zinc-700 text-zinc-100" : "bg-white/5 text-zinc-400"}`}>
                {c} phases
              </button>
            ))}
          </div>
        )}
        {draft?.phases.map((p, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-sm text-zinc-400">{p.weeks.length ? `W${p.weeks[0]}${p.weeks.length > 1 ? `–${p.weeks[p.weeks.length - 1]}` : ""}` : "skipped"}</span>
            {i === 0 ? (
              <span className="px-3.5 py-2 font-semibold">{formatScheme(p.scheme)}</span>
            ) : (
              <input
                value={custom[i] ?? formatScheme(p.scheme)}
                onChange={(e) => setCustom((c) => { const x = [...c]; x[i] = e.target.value; return x; })}
                className={`input py-2 font-semibold ${custom[i] && !parseScheme(custom[i]!, family) ? "border-rose-400/60" : ""}`}
              />
            )}
          </div>
        ))}
        {finalMode === "test" && <p className="text-sm text-zinc-400">W{goalWeek}: 1RM test at your goal, after warm-up singles.</p>}
        {custom.some(Boolean) && (
          <button type="button" onClick={() => setCustom([])} className="text-sm text-lime-400">Use proposed ladder</button>
        )}
      </section>

      <section className="card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="label">Plates for this lift</h2>
          <button type="button" onClick={() => setPlatesOn((p) => !p)} className={`rounded-full px-3 py-1 text-sm ${platesOn ? "bg-lime-400/15 text-lime-400" : "bg-white/5 text-zinc-400"}`}>
            {platesOn ? "Custom" : "Usual plates"}
          </button>
        </div>
        {platesOn ? (
          <input value={plates} onChange={(e) => setPlates(e.target.value)} className="input" placeholder="25, 20, 15, 10, 5, 2.5, 1.25" />
        ) : (
          <p className="text-sm text-zinc-400">{settings.plates.join(" · ")} kg on a {settings.bar} kg bar</p>
        )}
      </section>

      {preview && (
        <section className="card">
          <h2 className="label mb-2">Preview</h2>
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-max min-w-full text-sm tabular-nums">
              <thead>
                <tr>
                  {preview.map((_, i) => (
                    <th key={i} className="px-2 pb-1 text-center text-xs font-medium text-zinc-400">W{i + 1}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: Math.max(...preview.map((w) => w.length)) }, (_, r) => (
                  <tr key={r}>
                    {preview.map((wk, i) => {
                      const c = wk[r];
                      const bad = c && !plateBreakdown(c.weight, settings.bar, plateList).exact;
                      return (
                        <td key={i} className="px-2 py-1 text-center">
                          {c ? (
                            <span className={bad ? "text-rose-300" : ""}>
                              <b>{c.weight}</b>
                              <span className="text-zinc-400">×{c.reps}</span>
                            </span>
                          ) : <span className="text-zinc-700">·</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <button
        type="button"
        disabled={pending || !draft || !draft.startE1RM || !draft.goalE1RM}
        onClick={() => draft && start(() => saveLift(blockId, lift.id, draft))}
        className="btn-primary w-full disabled:opacity-50"
      >
        {pending ? "Saving…" : "Generate plan"}
      </button>
      {(!draft?.startE1RM || !draft?.goalE1RM) && <p className="text-center text-sm text-zinc-500">Add a start and a goal to generate the plan.</p>}
    </div>
  );
}
