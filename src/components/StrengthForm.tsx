"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { deleteStrength, saveStrength } from "@/app/actions";
import type { Exercise, SetEntry } from "@/lib/data";
import type { PlannedExercise } from "@/lib/plan";
import { nameKey } from "@/lib/block";

type Row = { weight: string; reps: string };
type Draft = { name: string; target: string; repsHint: string; weightHint: string; repsList?: string[]; sets: Row[] };

const fromLogged = (e: Exercise, plan?: PlannedExercise): Draft => ({
  name: e.name,
  target: plan?.target ?? "",
  repsHint: plan?.repsHint ?? "",
  weightHint: plan?.weightHint ?? "",
  repsList: plan?.repsList,
  sets: e.sets.map((s) => ({ weight: s.weight?.toString() ?? "", reps: s.reps?.toString() ?? "" })),
});

const fromPlan = (p: PlannedExercise): Draft => ({
  name: p.name,
  target: p.target,
  repsHint: p.repsHint,
  weightHint: p.weightHint,
  repsList: p.repsList,
  sets: Array.from({ length: p.sets }, () => ({ weight: "", reps: "" })),
});

const blank = (): Draft => ({ name: "", target: "", repsHint: "", weightHint: "", sets: [{ weight: "", reps: "" }] });

export default function StrengthForm({
  logged,
  plan,
  plannedId,
  title,
  day,
  back,
  names,
  last,
  blockPlan = {},
}: {
  logged?: { id: number; notes: string; exercises: Exercise[] };
  plan: PlannedExercise[];
  plannedId?: number;
  title: string;
  day: string;
  back: string;
  names: string[];
  last: Record<string, { day: string; sets: SetEntry[] }>;
  /** Planned sets from the strength block for this day, by nameKey. */
  blockPlan?: Record<string, { weight: number; reps: number }[]>;
}) {
  const [exercises, setExercises] = useState<Draft[]>(() => {
    if (!logged?.exercises.length) return plan.length ? plan.map(fromPlan) : [blank()];
    // Show the plan with what was logged filled in, keeping any empty planned sets.
    const key = (n: string) => n.trim().toLowerCase();
    const merged = plan.map((p) => {
      const e = logged.exercises.find((x) => key(x.name) === key(p.name));
      if (!e) return fromPlan(p);
      const d = fromLogged(e, p);
      while (d.sets.length < p.sets) d.sets.push({ weight: "", reps: "" });
      return d;
    });
    const extras = logged.exercises.filter((e) => !plan.some((p) => key(p.name) === key(e.name))).map((e) => fromLogged(e));
    return [...merged, ...extras];
  });

  const update = (i: number, fn: (d: Draft) => Draft) =>
    setExercises((xs) => xs.map((x, j) => (j === i ? fn(x) : x)));
  const setRow = (i: number, k: number, patch: Partial<Row>) =>
    update(i, (d) => ({ ...d, sets: d.sets.map((x, m) => (m === k ? { ...x, ...patch } : x)) }));

  const payload = JSON.stringify(
    exercises.map((e) => ({ name: e.name, sets: e.sets.map((s) => ({ weight: s.weight, reps: s.reps })) })),
  );

  return (
    <form action={saveStrength} className="space-y-3">
      {logged && <input type="hidden" name="id" value={logged.id} />}
      {plannedId && <input type="hidden" name="planned_id" value={plannedId} />}
      <input type="hidden" name="title" value={title} />
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="exercises" value={payload} />

      <datalist id="exercise-names">
        {names.map((n) => <option key={n} value={n} />)}
      </datalist>

      {exercises.map((ex, i) => {
        const prev = last[ex.name.trim().toLowerCase()];
        const bp = blockPlan[nameKey(ex.name)];
        const empty = ex.sets.every((x) => x.weight === "" && x.reps === "");
        return (
          <section key={i} className="card space-y-2.5">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <input
                  value={ex.name}
                  onChange={(e) => update(i, (d) => ({ ...d, name: e.target.value }))}
                  list="exercise-names"
                  placeholder="Exercise, e.g. Back squat"
                  className="w-full bg-transparent text-lg font-semibold outline-none placeholder:text-zinc-600"
                  maxLength={80}
                />
                {ex.target && <p className="text-sm text-lime-400/90">Target {ex.target}</p>}
              </div>
              <button
                type="button"
                onClick={() => setExercises((xs) => (xs.length > 1 ? xs.filter((_, j) => j !== i) : [blank()]))}
                className="px-1 text-xl text-zinc-600 active:text-rose-400"
                aria-label="Remove exercise"
              >
                ×
              </button>
            </div>

            {bp && (
              <div className="flex items-center justify-between gap-2 text-sm text-zinc-400">
                <span className="truncate">Block: {bp.map((x) => `${x.weight}×${x.reps}`).join(", ")}</span>
                {empty && (
                  <button
                    type="button"
                    onClick={() => update(i, (d) => ({ ...d, sets: bp.map((x) => ({ weight: String(x.weight), reps: String(x.reps) })) }))}
                    className="shrink-0 rounded-lg bg-lime-400/15 px-2.5 py-1 text-xs font-semibold text-lime-400"
                  >
                    Use plan
                  </button>
                )}
              </div>
            )}

            {prev && prev.day !== day && (
              <div className="flex items-center justify-between gap-2 text-sm text-zinc-400">
                <span className="truncate">
                  Last time: {prev.sets.map((s) => `${s.weight ?? "BW"}×${s.reps ?? "?"}`).join(", ")}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    update(i, (d) => ({
                      ...d,
                      sets: prev.sets.map((s) => ({ weight: s.weight?.toString() ?? "", reps: s.reps?.toString() ?? "" })),
                    }))
                  }
                  className="shrink-0 rounded-lg bg-white/5 px-2.5 py-1 text-xs font-medium text-lime-400"
                >
                  Same again
                </button>
              </div>
            )}

            <div className="grid grid-cols-[2rem_1fr_1fr_2rem] items-center gap-2 text-xs text-zinc-500">
              <span className="text-center">Set</span>
              <span>kg</span>
              <span>Reps</span>
              <span />
            </div>
            {ex.sets.map((s, k) => {
              const filled = s.weight !== "" || s.reps !== "";
              return (
                <div key={k} className="grid grid-cols-[2rem_1fr_1fr_2rem] items-center gap-2">
                  <span className={`text-center text-sm font-medium ${filled ? "text-lime-400" : "text-zinc-500"}`}>{k + 1}</span>
                  <input
                    inputMode="decimal"
                    value={s.weight}
                    onChange={(e) => setRow(i, k, { weight: e.target.value })}
                    placeholder={bp?.[k] ? String(bp[k].weight) : ex.weightHint || (k > 0 && ex.sets[k - 1].weight) || "kg"}
                    className="input py-2.5 text-center tabular-nums"
                  />
                  <input
                    inputMode="numeric"
                    value={s.reps}
                    onChange={(e) => setRow(i, k, { reps: e.target.value })}
                    placeholder={bp?.[k] ? String(bp[k].reps) : ex.repsList?.[k] || ex.repsHint || "reps"}
                    className="input py-2.5 text-center tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => update(i, (d) => ({ ...d, sets: d.sets.length > 1 ? d.sets.filter((_, m) => m !== k) : d.sets }))}
                    className="text-lg text-zinc-600 active:text-rose-400"
                    aria-label="Remove set"
                  >
                    ×
                  </button>
                </div>
              );
            })}
            <div className="flex gap-2">
              {(() => {
                // Autofill: copy the last filled set into every empty set after it.
                const src = ex.sets.findLastIndex((x) => x.weight !== "" || x.reps !== "");
                const canFill = src >= 0 && ex.sets.slice(src + 1).some((x) => x.weight === "" && x.reps === "");
                return canFill ? (
                  <button
                    type="button"
                    onClick={() =>
                      update(i, (d) => ({
                        ...d,
                        sets: d.sets.map((x, m) =>
                          m > src && x.weight === "" && x.reps === ""
                            ? // Pyramids keep their own reps per set, so only the weight is copied.
                              { weight: d.sets[src].weight, reps: d.repsList ? "" : d.sets[src].reps }
                            : x,
                        ),
                      }))
                    }
                    className="flex-1 rounded-xl bg-lime-400/15 py-2 text-sm font-semibold text-lime-400 active:bg-lime-400/25"
                  >
                    Autofill {ex.sets[src].weight || "BW"}{ex.repsList ? " kg" : ` × ${ex.sets[src].reps || "?"}`}
                  </button>
                ) : null;
              })()}
              <button
                type="button"
                onClick={() => update(i, (d) => ({ ...d, sets: [...d.sets, { ...(d.sets[d.sets.length - 1] ?? { weight: "", reps: "" }) }] }))}
                className="flex-1 rounded-xl border border-dashed border-white/10 py-2 text-sm text-zinc-400 active:bg-white/5"
              >
                + Add set
              </button>
            </div>
          </section>
        );
      })}

      <button type="button" onClick={() => setExercises((xs) => [...xs, blank()])} className="btn-ghost w-full">
        + Add exercise
      </button>

      <textarea name="notes" defaultValue={logged?.notes ?? ""} placeholder="How did it go? (optional)" rows={2} className="input" maxLength={2000} />

      <SaveButton />

      {logged && (
        <button
          formAction={deleteStrength}
          formNoValidate
          onClick={(e) => { if (!confirm("Clear what you logged for this session?")) e.preventDefault(); }}
          className="w-full py-3 text-sm text-rose-400"
        >
          Clear logged sets
        </button>
      )}
    </form>
  );
}

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="btn-primary w-full disabled:opacity-60">
      {pending ? "Saving…" : "Save session"}
    </button>
  );
}
