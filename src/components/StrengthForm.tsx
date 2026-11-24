"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { deleteStrength, saveStrength } from "@/app/actions";
import type { Exercise, SetEntry } from "@/lib/data";

type Draft = { name: string; sets: { weight: string; reps: string }[] };

const toDraft = (e: Exercise): Draft => ({
  name: e.name,
  sets: e.sets.map((s) => ({ weight: s.weight?.toString() ?? "", reps: s.reps?.toString() ?? "" })),
});

const blank = (): Draft => ({ name: "", sets: [{ weight: "", reps: "" }] });

export default function StrengthForm({
  initial,
  names,
  last,
  defaultDay,
}: {
  initial?: { id: number; day: string; title: string; notes: string; exercises: Exercise[] };
  names: string[];
  last: Record<string, { day: string; sets: SetEntry[] }>;
  defaultDay: string;
}) {
  const [exercises, setExercises] = useState<Draft[]>(
    initial?.exercises.length ? initial.exercises.map(toDraft) : [blank()],
  );

  const update = (i: number, fn: (d: Draft) => Draft) =>
    setExercises((xs) => xs.map((x, j) => (j === i ? fn(x) : x)));

  const payload = JSON.stringify(
    exercises.map((e) => ({ name: e.name, sets: e.sets.map((s) => ({ weight: s.weight, reps: s.reps })) })),
  );

  return (
    <form action={saveStrength} className="space-y-4">
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <input type="hidden" name="exercises" value={payload} />

      <div className="grid grid-cols-[1fr_auto] gap-3">
        <input name="title" defaultValue={initial?.title ?? ""} placeholder="Session name, e.g. Lower body" className="input" maxLength={200} />
        <input type="date" name="day" defaultValue={initial?.day ?? defaultDay} className="input w-[9.5rem]" required />
      </div>

      <datalist id="exercise-names">
        {names.map((n) => <option key={n} value={n} />)}
      </datalist>

      {exercises.map((ex, i) => {
        const prev = last[ex.name.trim().toLowerCase()];
        return (
          <section key={i} className="card space-y-3">
            <div className="flex items-center gap-2">
              <input
                value={ex.name}
                onChange={(e) => update(i, (d) => ({ ...d, name: e.target.value }))}
                list="exercise-names"
                placeholder="Exercise, e.g. Back squat"
                className="input font-semibold"
                maxLength={80}
              />
              <button
                type="button"
                onClick={() => setExercises((xs) => (xs.length > 1 ? xs.filter((_, j) => j !== i) : [blank()]))}
                className="px-2 text-xl text-zinc-600 active:text-rose-400"
                aria-label="Remove exercise"
              >
                ×
              </button>
            </div>

            {prev && !initial && (
              <div className="flex items-center justify-between gap-2 text-sm text-zinc-400">
                <span className="truncate">
                  Last time: {prev.sets.map((s) => `${s.weight ?? "BW"}×${s.reps ?? "?"}`).join(", ")}
                </span>
                <button
                  type="button"
                  onClick={() => update(i, (d) => ({ ...d, sets: toDraft({ name: d.name, sets: prev.sets }).sets }))}
                  className="shrink-0 rounded-lg bg-white/5 px-2.5 py-1 text-xs font-medium text-lime-400"
                >
                  Same again
                </button>
              </div>
            )}

            <div className="grid grid-cols-[2rem_1fr_1fr_2rem] items-center gap-2 text-xs text-zinc-500">
              <span>Set</span>
              <span>kg</span>
              <span>Reps</span>
              <span />
            </div>
            {ex.sets.map((s, k) => (
              <div key={k} className="grid grid-cols-[2rem_1fr_1fr_2rem] items-center gap-2">
                <span className="text-center text-sm text-zinc-500">{k + 1}</span>
                <input
                  inputMode="decimal"
                  value={s.weight}
                  onChange={(e) => update(i, (d) => ({ ...d, sets: d.sets.map((x, m) => (m === k ? { ...x, weight: e.target.value } : x)) }))}
                  placeholder="0"
                  className="input py-2.5 text-center tabular-nums"
                />
                <input
                  inputMode="numeric"
                  value={s.reps}
                  onChange={(e) => update(i, (d) => ({ ...d, sets: d.sets.map((x, m) => (m === k ? { ...x, reps: e.target.value } : x)) }))}
                  placeholder="0"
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
            ))}
            <button
              type="button"
              onClick={() => update(i, (d) => ({ ...d, sets: [...d.sets, { ...(d.sets[d.sets.length - 1] ?? { weight: "", reps: "" }) }] }))}
              className="w-full rounded-xl border border-dashed border-white/10 py-2 text-sm text-zinc-400 active:bg-white/5"
            >
              + Add set
            </button>
          </section>
        );
      })}

      <button type="button" onClick={() => setExercises((xs) => [...xs, blank()])} className="btn-ghost w-full">
        + Add exercise
      </button>

      <textarea name="notes" defaultValue={initial?.notes ?? ""} placeholder="Notes (optional)" rows={2} className="input" maxLength={2000} />

      <SaveButton />

      {initial && (
        <button
          formAction={deleteStrength}
          formNoValidate
          onClick={(e) => { if (!confirm("Delete this session?")) e.preventDefault(); }}
          className="w-full py-3 text-sm text-rose-400"
        >
          Delete session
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
