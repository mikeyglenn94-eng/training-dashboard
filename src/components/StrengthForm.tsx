"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { autosaveStrength, deleteStrength, saveStrength } from "@/app/actions";
import type { Exercise, SetEntry } from "@/lib/data";
import type { PlannedExercise } from "@/lib/plan";
import { nameKey } from "@/lib/board-core";
import type { Hint } from "@/lib/board";

type Row = { weight: string; reps: string };
type Draft = { planName?: string; name: string; note: string; target: string; repsHint: string; weightHint: string; repsList?: string[]; sets: Row[] };

const fromLogged = (e: Exercise, plan?: PlannedExercise): Draft => ({
  planName: plan?.name,
  name: e.name,
  note: e.note ?? "",
  target: plan?.target ?? "",
  repsHint: plan?.repsHint ?? "",
  weightHint: plan?.weightHint ?? "",
  repsList: plan?.repsList,
  sets: e.sets.map((s) => ({ weight: s.weight?.toString() ?? "", reps: s.reps?.toString() ?? "" })),
});

const fromPlan = (p: PlannedExercise): Draft => ({
  planName: p.name,
  name: p.name,
  note: "",
  target: p.target,
  repsHint: p.repsHint,
  weightHint: p.weightHint,
  repsList: p.repsList,
  sets: Array.from({ length: p.sets }, () => ({ weight: "", reps: "" })),
});

const key = (n: string) => n.trim().toLowerCase();

const blank = (): Draft => ({ name: "", note: "", target: "", repsHint: "", weightHint: "", sets: [{ weight: "", reps: "" }] });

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
  logged?: { id: number; notes: string; exercises: Exercise[]; skipped?: string[] };
  plan: PlannedExercise[];
  plannedId?: number;
  title: string;
  day: string;
  back: string;
  names: string[];
  last: Record<string, { day: string; sets: SetEntry[]; note?: string }>;
  /** Planned sets from the strength block for this day, by nameKey. */
  blockPlan?: Record<string, Hint>;
}) {
  const [exercises, setExercises] = useState<Draft[]>(() => {
    const skipped = new Set(logged?.skipped ?? []);
    const shown = plan.filter((p) => !skipped.has(key(p.name)) || logged?.exercises.some((x) => key(x.name) === key(p.name)));
    if (!logged?.exercises.length) return shown.length ? shown.map(fromPlan) : [blank()];
    // Show the plan with what was logged filled in, keeping any empty planned sets.
    // Planned exercises that were removed (or renamed) stay away.
    const merged = shown.map((p) => {
      const e = logged.exercises.find((x) => key(x.name) === key(p.name));
      if (!e) return fromPlan(p);
      const d = fromLogged(e, p);
      while (d.sets.length < p.sets) d.sets.push({ weight: "", reps: "" });
      return d;
    });
    const extras = logged.exercises.filter((e) => !plan.some((p) => key(p.name) === key(e.name))).map((e) => fromLogged(e));
    return [...merged, ...extras];
  });

  const [openNotes, setOpenNotes] = useState<Set<number>>(new Set());
  const update = (i: number, fn: (d: Draft) => Draft) =>
    setExercises((xs) => xs.map((x, j) => (j === i ? fn(x) : x)));
  const setRow = (i: number, k: number, patch: Partial<Row>) =>
    update(i, (d) => ({ ...d, sets: d.sets.map((x, m) => (m === k ? { ...x, ...patch } : x)) }));

  const [notes, setNotes] = useState(logged?.notes ?? "");
  // Planned exercises no longer on the page (removed or renamed), so they don't come back.
  // A renamed planned exercise with nothing logged yet isn't saved, so it keeps its planned slot.
  const unlogged = (e: Draft) => e.sets.every((x) => x.weight.trim() === "" && x.reps.trim() === "");
  const skipped = plan
    .filter((p) => !exercises.some((e) => key(e.name) === key(p.name) || (e.planName && key(e.planName) === key(p.name) && unlogged(e))))
    .map((p) => key(p.name));
  const skippedJson = JSON.stringify(skipped);
  const toSave = exercises.map((e) => ({ planName: e.planName, name: e.name, note: e.note.trim() || undefined, sets: e.sets.map((s) => ({ weight: s.weight, reps: s.reps })) }));
  const payload = JSON.stringify(toSave);

  // ---- Autosave ----
  // Every change is kept on the phone straight away, then saved to the app a moment later.
  // If there's no signal it keeps retrying; the phone copy is restored if the page is reopened first.
  const [savedId, setSavedId] = useState<number | undefined>(logged?.id);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "offline">("idle");
  const draftKey = `strength-draft-${plannedId ?? day}`;
  const latest = useRef({ exercises: toSave, notes, skipped });
  const idRef = useRef(savedId);
  const version = useRef(0); // bumps on every edit
  const savedVersion = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopped = useRef(false);
  const retry = useRef<() => void>(() => {});
  const lastSeen = useRef(payload + "\u0000" + notes + "\u0000" + skippedJson);

  const saveNow = useCallback(() => {
    clearTimeout(timer.current);
    if (stopped.current || savedVersion.current === version.current) return chain.current;
    chain.current = chain.current.then(async () => {
      const v = version.current;
      if (stopped.current || savedVersion.current >= v) return;
      setStatus("saving");
      try {
        const id = await autosaveStrength({
          id: idRef.current,
          plannedId,
          day,
          title,
          notes: latest.current.notes,
          exercises: latest.current.exercises,
          skipped: latest.current.skipped,
        });
        if (id) {
          idRef.current = id;
          setSavedId(id);
        } else {
          // Nothing logged yet, so nothing saved to the app; the phone copy keeps any removals.
          savedVersion.current = Math.max(savedVersion.current, v);
          setStatus("idle");
          return;
        }
        savedVersion.current = Math.max(savedVersion.current, v);
        if (savedVersion.current === version.current) {
          try { localStorage.removeItem(draftKey); } catch {}
          setStatus("saved");
        }
      } catch {
        setStatus("offline");
        timer.current = setTimeout(() => retry.current(), 5000);
      }
    });
    return chain.current;
  }, [plannedId, day, title, draftKey]);
  useEffect(() => {
    retry.current = () => void saveNow();
  }, [saveNow]);

  // Restore an unsaved copy left on this phone (e.g. no signal last time).
  useEffect(() => {
    let draft: { exercises: { planName?: string; name: string; note?: string; sets: Row[] }[]; notes: string } | null = null;
    try { draft = JSON.parse(localStorage.getItem(draftKey) ?? "null"); } catch {}
    if (!draft?.exercises?.length) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off restore from phone storage
    setExercises((xs) =>
      draft.exercises.map((e) => {
        const p = xs.find((x) => key(x.name) === key(e.name) || (e.planName && x.planName && key(x.planName) === key(e.planName))) ?? blank();
        return { ...p, planName: e.planName ?? p.planName, name: e.name, note: e.note ?? p.note, sets: e.sets.length ? e.sets : p.sets };
      }),
    );
    setNotes(draft.notes ?? "");
  }, [draftKey]);

  // On every edit: keep a phone copy now, save to the app shortly after.
  useEffect(() => {
    latest.current = { exercises: JSON.parse(payload), notes, skipped: JSON.parse(skippedJson) };
    // Only real changes count (not just opening the page).
    const snap = payload + "\u0000" + notes + "\u0000" + skippedJson;
    if (snap === lastSeen.current || stopped.current) return;
    lastSeen.current = snap;
    version.current += 1;
    try { localStorage.setItem(draftKey, JSON.stringify(latest.current)); } catch {}
    clearTimeout(timer.current);
    timer.current = setTimeout(saveNow, 800);
  }, [payload, notes, skippedJson, draftKey, saveNow]);

  // Save straight away when the phone is locked, the app is switched, or the page is left.
  useEffect(() => {
    const flush = () => { void saveNow(); };
    const onHide = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    window.addEventListener("online", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("online", flush);
      flush();
    };
  }, [saveNow]);

  return (
    <form
      action={saveStrength}
      onSubmit={() => {
        // The Save button sends everything itself; stop autosave so they don't overlap.
        stopped.current = true;
        clearTimeout(timer.current);
        try { localStorage.removeItem(draftKey); } catch {}
      }}
      className="space-y-3"
    >
      {savedId && <input type="hidden" name="id" value={savedId} />}
      {plannedId && <input type="hidden" name="planned_id" value={plannedId} />}
      <input type="hidden" name="title" value={title} />
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="exercises" value={payload} />
      <input type="hidden" name="skipped" value={skippedJson} />

      <datalist id="exercise-names">
        {names.map((n) => <option key={n} value={n} />)}
      </datalist>

      {exercises.map((ex, i) => {
        const prev = last[ex.name.trim().toLowerCase()];
        const hint = blockPlan[nameKey(ex.name)];
        const bp = hint?.sets.length ? hint.sets : undefined;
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
                {ex.note === "" && !openNotes.has(i) ? (
                  <button type="button" onClick={() => setOpenNotes((o) => new Set(o).add(i))} className="mt-0.5 text-sm text-zinc-500 active:text-zinc-300">
                    + Note
                  </button>
                ) : (
                  <textarea
                    value={ex.note}
                    autoFocus={openNotes.has(i) && ex.note === ""}
                    onChange={(e) => update(i, (d) => ({ ...d, note: e.target.value }))}
                    onBlur={() => ex.note.trim() === "" && setOpenNotes((o) => { const n = new Set(o); n.delete(i); return n; })}
                    rows={Math.min(4, Math.max(1, Math.ceil(ex.note.length / 38)))}
                    placeholder="Note, e.g. felt strong, belt on last set"
                    className="mt-1.5 w-full resize-none rounded-lg bg-white/5 px-2.5 py-1.5 text-sm text-zinc-200 outline-none placeholder:text-zinc-600 focus:bg-white/10"
                    maxLength={500}
                  />
                )}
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

            {hint && (
              <div className="flex items-center justify-between gap-2 text-sm text-zinc-400">
                <span className="truncate">{hint.label}</span>
                {empty && bp && (
                  <button
                    type="button"
                    onClick={() => update(i, (d) => ({ ...d, sets: bp.map((x) => ({ weight: x.weight == null ? "" : String(x.weight), reps: x.reps == null ? "" : String(x.reps) })) }))}
                    className="shrink-0 rounded-lg bg-lime-400/15 px-2.5 py-1 text-xs font-semibold text-lime-400"
                  >
                    Use plan
                  </button>
                )}
              </div>
            )}

            {prev && prev.day !== day && (
              <div className="flex items-center justify-between gap-2 text-sm text-zinc-400">
                <span className="min-w-0">
                  <span className="block truncate">Last time: {prev.sets.map((s) => `${s.weight ?? "BW"}×${s.reps ?? "?"}`).join(", ")}</span>
                  {prev.note && <span className="block truncate text-xs italic text-zinc-500">“{prev.note}”</span>}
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
                    placeholder={bp?.[k]?.weight != null ? String(bp[k].weight) : ex.weightHint || (k > 0 && ex.sets[k - 1].weight) || "kg"}
                    className="input py-2.5 text-center tabular-nums"
                  />
                  <input
                    inputMode="numeric"
                    value={s.reps}
                    onChange={(e) => setRow(i, k, { reps: e.target.value })}
                    placeholder={bp?.[k]?.reps != null ? String(bp[k].reps) : ex.repsList?.[k] || ex.repsHint || "reps"}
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
                // Autofill: copy the last filled set's weight into every empty set after it, and fill the reps
                // with what each set calls for (block plan, then pyramid reps), else the same reps again.
                const src = ex.sets.findLastIndex((x) => x.weight !== "" || x.reps !== "");
                const canFill = src >= 0 && ex.sets.slice(src + 1).some((x) => x.weight === "" && x.reps === "");
                if (!canFill) return null;
                const fixedReps = /^\d+$/.test(ex.repsHint) ? ex.repsHint : "";
                const repsFor = (m: number) =>
                  (bp?.[m]?.reps != null ? String(bp[m].reps) : "") || ex.repsList?.[m] || ex.sets[src].reps || fixedReps;
                const targets = ex.sets.map((x, m) => m > src && x.weight === "" && x.reps === "");
                const repsShown = [...new Set(targets.flatMap((t, m) => (t ? [repsFor(m) || "?"] : [])))];
                return (
                  <button
                    type="button"
                    onClick={() =>
                      update(i, (d) => ({
                        ...d,
                        sets: d.sets.map((x, m) =>
                          targets[m]
                            ? { weight: d.sets[src].weight, reps: repsFor(m) }
                            : m === src && x.reps === "" // only the weight typed in the first set: give it its reps too
                              ? { ...x, reps: (bp?.[m]?.reps != null ? String(bp[m].reps) : "") || ex.repsList?.[m] || fixedReps }
                              : x,
                        ),
                      }))
                    }
                    className="flex-1 rounded-xl bg-lime-400/15 py-2 text-sm font-semibold text-lime-400 active:bg-lime-400/25"
                  >
                    Autofill {ex.sets[src].weight || "BW"} × {repsShown.join("/")}
                  </button>
                );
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

      <textarea name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How did it go? (optional)" rows={2} className="input" maxLength={2000} />

      <p className={`text-center text-sm ${status === "offline" ? "text-amber-400" : "text-zinc-500"}`} aria-live="polite">
        {status === "saving" && "Saving…"}
        {status === "saved" && "All changes saved"}
        {status === "offline" && "No signal – kept on this phone, will save when back online"}
        {status === "idle" && "Changes save automatically"}
      </p>

      <SaveButton />

      {savedId && (
        <button
          formAction={deleteStrength}
          formNoValidate
          onClick={(e) => {
            if (!confirm("Clear what you logged for this session?")) return e.preventDefault();
            stopped.current = true;
            clearTimeout(timer.current);
            try { localStorage.removeItem(draftKey); } catch {}
          }}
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
      {pending ? "Saving…" : "Done"}
    </button>
  );
}
