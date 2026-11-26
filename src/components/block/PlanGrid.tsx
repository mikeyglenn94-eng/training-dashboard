"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setOverride } from "@/app/strength/actions";
import { plateText, ROLE_LABEL, type PlannedSet } from "@/lib/block";

export default function PlanGrid({
  blockId,
  liftId,
  weeks,
  currentWeek,
  phaseOf,
  sets,
  course,
  bar,
  plates,
}: {
  blockId: number;
  liftId: string;
  weeks: number;
  currentWeek: number;
  /** Scheme label per week, e.g. "5×4" or "1RM test". */
  phaseOf: string[];
  /** [week-1] -> planned sets */
  sets: PlannedSet[][];
  course: number[];
  bar: number;
  plates: number[];
}) {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<PlannedSet | null>(null);
  const rows = Math.max(0, ...sets.map((s) => s.length));
  const overrides = sets.flat().filter((s) => s.override).length;

  return (
    <section className="card">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between" aria-expanded={open}>
        <span className="label">Full plan</span>
        <span className="text-sm text-zinc-400">
          {overrides > 0 && <span className="mr-2 text-amber-300">{overrides} edited</span>}
          {open ? "Hide ▴" : "Show ▾"}
        </span>
      </button>
      {open && (
        <>
          <div className="-mx-4 mt-3 overflow-x-auto px-4 pb-1">
            <table className="w-max min-w-full border-separate border-spacing-0 text-sm tabular-nums">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-zinc-900 pr-2 text-left text-xs font-medium text-zinc-500">Set</th>
                  {sets.map((_, i) => {
                    const boundary = i > 0 && phaseOf[i] !== phaseOf[i - 1];
                    return (
                      <th
                        key={i}
                        className={`px-1.5 pb-1 text-center text-xs font-medium ${i + 1 === currentWeek ? "text-lime-400" : "text-zinc-400"} ${boundary ? "border-l border-lime-400/30" : ""}`}
                      >
                        W{i + 1}
                        <span className="block text-[10px] font-normal text-zinc-500">{phaseOf[i]}</span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: rows }, (_, r) => (
                  <tr key={r}>
                    <td className="sticky left-0 z-10 bg-zinc-900 pr-2 text-xs text-zinc-500">{r + 1}</td>
                    {sets.map((wk, i) => {
                      const c = wk[r];
                      const boundary = i > 0 && phaseOf[i] !== phaseOf[i - 1];
                      return (
                        <td key={i} className={`p-0.5 ${boundary ? "border-l border-lime-400/30" : ""}`}>
                          {c ? (
                            <button
                              onClick={() => setEdit(c)}
                              className={`relative w-full min-w-[4.25rem] rounded-lg px-1.5 py-1.5 text-center active:bg-white/10 ${
                                c.override ? "bg-amber-400/10 ring-1 ring-amber-400/50" : i + 1 === currentWeek ? "bg-lime-400/10" : "bg-white/[0.03]"
                              }`}
                            >
                              <span className="font-semibold">{c.weight}</span>
                              <span className="text-zinc-400">×{c.reps}</span>
                              {c.override && <span className="absolute right-1 top-0.5 text-[9px] text-amber-300">✎</span>}
                            </button>
                          ) : (
                            <span className="block text-center text-zinc-700">·</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="sticky left-0 z-10 bg-zinc-900 pr-2 pt-2 text-[11px] text-zinc-500">e1RM</td>
                  {course.map((v, i) => (
                    <td key={i} className="pt-2 text-center text-xs text-zinc-400">{Math.round(v)}</td>
                  ))}
                </tr>
                <tr>
                  <td className="sticky left-0 z-10 bg-zinc-900 pr-2 text-[11px] text-zinc-500">Volume</td>
                  {sets.map((wk, i) => (
                    <td key={i} className="text-center text-xs text-zinc-400">
                      {Math.round(wk.reduce((t, s) => t + s.weight * s.reps, 0)).toLocaleString("en-GB")}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="mt-2 text-xs text-zinc-500">Tap a cell to change it. Edited cells (amber) stay put when the plan is redone.</p>
        </>
      )}
      {edit && (
        <CellEditor
          key={`${edit.week}:${edit.slot}`}
          cell={edit}
          weeks={weeks}
          bar={bar}
          plates={plates}
          onClose={() => setEdit(null)}
          save={(w, r) => setOverride(blockId, liftId, edit.week, edit.slot, w, r)}
        />
      )}
    </section>
  );
}

function CellEditor({
  cell,
  bar,
  plates,
  onClose,
  save,
}: {
  cell: PlannedSet;
  weeks: number;
  bar: number;
  plates: number[];
  onClose: () => void;
  save: (w: number | null, r: number | null) => Promise<void>;
}) {
  const [weight, setWeight] = useState(String(cell.weight));
  const [reps, setReps] = useState(String(cell.reps));
  const [pending, start] = useTransition();
  const router = useRouter();
  const w = parseFloat(weight.replace(",", "."));
  const done = (fn: () => Promise<void>) =>
    start(async () => {
      await fn();
      router.refresh();
      onClose();
    });

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/60" onClick={onClose}>
      <div className="mx-auto w-full max-w-lg rounded-t-3xl bg-zinc-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
        <p className="label">Week {cell.week} · set {cell.slot + 1} · {ROLE_LABEL[cell.role]}</p>
        <p className="mt-1 text-sm text-zinc-400">
          Projected {cell.projected.weight} kg × {cell.projected.reps}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="text-sm text-zinc-400">
            kg
            <input value={weight} onChange={(e) => setWeight(e.target.value)} inputMode="decimal" className="input mt-1 text-center tabular-nums" autoFocus />
          </label>
          <label className="text-sm text-zinc-400">
            Reps
            <input value={reps} onChange={(e) => setReps(e.target.value)} inputMode="numeric" className="input mt-1 text-center tabular-nums" />
          </label>
        </div>
        {Number.isFinite(w) && <p className="mt-2 text-sm text-zinc-400">{plateText(w, bar, plates)}</p>}
        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="btn-ghost flex-1">Cancel</button>
          <button
            disabled={pending}
            onClick={() => {
              const nw = Number.isFinite(w) ? w : null;
              const nr = parseInt(reps, 10);
              // Only store what differs from the projection.
              done(() => save(nw != null && nw !== cell.projected.weight ? nw : null, Number.isFinite(nr) && nr !== cell.projected.reps ? nr : null));
            }}
            className="btn-primary flex-1 disabled:opacity-60"
          >
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
        {cell.override && (
          <button disabled={pending} onClick={() => done(() => save(null, null))} className="mt-3 w-full py-2 text-sm text-amber-300">
            Reset to projected ({cell.projected.weight} × {cell.projected.reps})
          </button>
        )}
      </div>
    </div>
  );
}
