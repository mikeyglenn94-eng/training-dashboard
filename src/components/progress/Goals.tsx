"use client";

import { useState, useTransition } from "react";
import { saveGoalsAction } from "@/app/actions";

const IDEAS = ["Half marathon in 1:30", "Sub-20 min 5K", "10K under 42 min", "Bench 100 kg", "Squat 140 kg", "Build muscle, keep running"];

/** Up to two main goals; the 4-week review is written towards them. */
export default function Goals({ goals }: { goals: string[] }) {
  const [editing, setEditing] = useState(goals.length === 0);
  const [vals, setVals] = useState([goals[0] ?? "", goals[1] ?? ""]);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      await saveGoalsAction(vals);
      setEditing(false);
    });

  if (!editing)
    return (
      <section className="card mb-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="label">Your goals</h2>
          <button onClick={() => setEditing(true)} className="text-sm text-lime-400">Edit</button>
        </div>
        <ol className="space-y-1.5">
          {goals.map((g, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-lime-400/15 text-xs font-bold text-lime-400">{i + 1}</span>
              <span className="font-medium">{g}</span>
            </li>
          ))}
        </ol>
      </section>
    );

  return (
    <section className="card mb-3 space-y-2.5">
      <h2 className="label">Your goals (up to 2)</h2>
      {vals.map((v, i) => (
        <input
          key={i}
          value={v}
          onChange={(e) => setVals((x) => x.map((y, j) => (j === i ? e.target.value : y)))}
          placeholder={i === 0 ? "Main goal, e.g. Half marathon in 1:30 by April" : "Second goal (optional)"}
          className="input"
          maxLength={120}
        />
      ))}
      <div className="flex flex-wrap gap-1.5">
        {IDEAS.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setVals((x) => (x[0] ? [x[0], g] : [g, x[1]]))}
            className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-zinc-300 active:bg-white/5"
          >
            {g}
          </button>
        ))}
      </div>
      <div className="flex gap-2 pt-1">
        <button onClick={save} disabled={pending} className="btn-primary flex-1 disabled:opacity-60">
          {pending ? "Saving…" : "Save goals"}
        </button>
        {goals.length > 0 && (
          <button onClick={() => { setVals([goals[0] ?? "", goals[1] ?? ""]); setEditing(false); }} className="btn-ghost">
            Cancel
          </button>
        )}
      </div>
    </section>
  );
}
