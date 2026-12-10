"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { autosaveStrength, deleteStrength, saveStrength } from "@/app/actions";
import type { Exercise, SetEntry } from "@/lib/data";
import type { PlannedExercise } from "@/lib/plan";
import { nameKey } from "@/lib/board-core";
import type { Hint } from "@/lib/board";
import { setText } from "@/lib/sets";
import { groupMap, groupPlaces, regroupAfterDrop, tidy, toggleLink } from "@/lib/groups";

/** One set row. `drop`: a drop set done straight after the row above it. */
type Row = { weight: string; reps: string; drop?: boolean };
type Draft = { uid: string; group?: string; planName?: string; name: string; note: string; target: string; repsHint: string; weightHint: string; repsList?: string[]; sets: Row[] };

/** A stable id per exercise card, so dragging and open notes follow the card, not its position. */
let seq = 0;
const newUid = () => `x${++seq}`;

const fromLogged = (e: Exercise, plan?: PlannedExercise): Draft => ({
  uid: newUid(),
  group: plan?.group,
  planName: plan?.name,
  name: e.name,
  note: e.note ?? "",
  target: plan?.target ?? "",
  repsHint: plan?.repsHint ?? "",
  weightHint: plan?.weightHint ?? "",
  repsList: plan?.repsList,
  sets: e.sets.map((s) => ({ weight: s.weight?.toString() ?? "", reps: s.reps?.toString() ?? "", ...(s.drop ? { drop: true } : {}) })),
});

const fromPlan = (p: PlannedExercise): Draft => ({
  uid: newUid(),
  group: p.group,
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

const blank = (): Draft => ({ uid: newUid(), name: "", note: "", target: "", repsHint: "", weightHint: "", sets: [{ weight: "", reps: "" }] });

type Logged = { id: number; notes: string; exercises: Exercise[]; skipped?: string[]; order?: string[]; groups?: Record<string, string> | null };

/** The cards a session opens with: the plan, with what was logged filled in, in the saved order. */
function startingList(plan: PlannedExercise[], logged?: Logged): Draft[] {
  const skipped = new Set(logged?.skipped ?? []);
  const shown = plan.filter((p) => !skipped.has(key(p.name)) || logged?.exercises.some((x) => key(x.name) === key(p.name)));
  if (!logged) return shown.length ? shown.map(fromPlan) : [blank()];
  // Show the plan with what was logged filled in, keeping any empty planned sets.
  // Planned exercises that were removed (or renamed) stay away.
  const merged = shown.map((p) => {
    const e = logged.exercises.find((x) => key(x.name) === key(p.name));
    if (!e) return fromPlan(p);
    const d = fromLogged(e, p);
    while (d.sets.filter((x) => !x.drop).length < p.sets) d.sets.push({ weight: "", reps: "" });
    return d;
  });
  const extras = logged.exercises.filter((e) => !plan.some((p) => key(p.name) === key(e.name))).map((e) => fromLogged(e));
  // Exercises added but not logged yet aren't in the log, only in the saved order: bring them back.
  const order = logged.order ?? [];
  const all = [...merged, ...extras];
  for (const n of order) if (!all.some((d) => key(d.name) === key(n))) all.push({ ...blank(), name: n });
  // The order they were dragged into, if any (exercises it doesn't mention keep their place at the end).
  const keys = order.map(key);
  const at = (d: Draft) => (keys.includes(key(d.name)) ? keys.indexOf(key(d.name)) : Infinity);
  return all.length ? all.sort((a, b) => at(a) - at(b)) : [blank()];
}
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
  logged?: Logged;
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
    const list = startingList(plan, logged);
    // Supersets/circuits saved from the logger replace the plan's; never saved = the plan's stand.
    const saved = logged?.groups;
    if (saved) for (const d of list) d.group = saved[key(d.name)] ? `saved${saved[key(d.name)]}` : undefined;
    return tidy(list);
  });



  const [openNotes, setOpenNotes] = useState<Set<string>>(new Set());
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
  const toSave = exercises.map((e) => ({ group: e.group, planName: e.planName, name: e.name, note: e.note.trim() || undefined, sets: e.sets.map((s) => ({ weight: s.weight, reps: s.reps, ...(s.drop ? { drop: true } : {}) })) }));
  const payload = JSON.stringify(toSave);
  const orderJson = JSON.stringify(exercises.map((e) => e.name.trim()).filter(Boolean));
  const groupsJson = JSON.stringify(groupMap(exercises));

  // ---- Autosave ----
  // Every change is kept on the phone straight away, then saved to the app a moment later.
  // If there's no signal it keeps retrying; the phone copy is restored if the page is reopened first.
  const [savedId, setSavedId] = useState<number | undefined>(logged?.id);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "offline">("idle");
  const draftKey = `strength-draft-${plannedId ?? day}`;
  const latest = useRef({ exercises: toSave, notes, skipped, order: JSON.parse(orderJson) as string[], groups: JSON.parse(groupsJson) as Record<string, string> });
  const idRef = useRef(savedId);
  const version = useRef(0); // bumps on every edit
  const savedVersion = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopped = useRef(false);
  const retry = useRef<() => void>(() => {});
  const lastSeen = useRef([payload, notes, skippedJson, orderJson, groupsJson].join("\u0000"));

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
          order: latest.current.order,
          groups: latest.current.groups,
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
  }, [plannedId, day, title, draftKey, setStatus, setSavedId]);
  useEffect(() => {
    retry.current = () => void saveNow();
  }, [saveNow]);

  // Restore an unsaved copy left on this phone (e.g. no signal last time).
  useEffect(() => {
    let draft: { exercises: { group?: string; planName?: string; name: string; note?: string; sets: Row[] }[]; notes: string } | null = null;
    try { draft = JSON.parse(localStorage.getItem(draftKey) ?? "null"); } catch {}
    if (!draft?.exercises?.length) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off restore from phone storage
    setExercises((xs) =>
      draft.exercises.map((e) => {
        const p = xs.find((x) => key(x.name) === key(e.name) || (e.planName && x.planName && key(x.planName) === key(e.planName))) ?? blank();
        return { ...p, uid: newUid(), group: e.group, planName: e.planName ?? p.planName, name: e.name, note: e.note ?? p.note, sets: e.sets.length ? e.sets : p.sets };
      }),
    );
    setNotes(draft.notes ?? "");
  }, [draftKey]);

  // On every edit: keep a phone copy now, save to the app shortly after.
  useEffect(() => {
    latest.current = { exercises: JSON.parse(payload), notes, skipped: JSON.parse(skippedJson), order: JSON.parse(orderJson), groups: JSON.parse(groupsJson) };
    // Only real changes count (not just opening the page).
    const snap = [payload, notes, skippedJson, orderJson, groupsJson].join("\u0000");
    if (snap === lastSeen.current || stopped.current) return;
    lastSeen.current = snap;
    version.current += 1;
    try { localStorage.setItem(draftKey, JSON.stringify(latest.current)); } catch {}
    clearTimeout(timer.current);
    timer.current = setTimeout(saveNow, 800);
  }, [payload, notes, skippedJson, orderJson, groupsJson, draftKey, saveNow]);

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

  // ---- Drag to reorder ----
  // Press the ⠿ handle: every card shrinks to one line so the whole list fits, the card follows the
  // finger, and the others make room. Cards are only re-ordered visually (CSS order) while dragging,
  // so the element under the finger never moves in the page (iOS would drop the touch); the new
  // order is saved on release.
  const listRef = useRef<HTMLDivElement>(null);
  const cards = useRef(new Map<string, HTMLElement>());
  const [preview, setPreview] = useState<string[] | null>(null); // uids in the order shown while dragging
  const [lifted, setLifted] = useState<string | null>(null);
  const drag = useRef<{ uid: string; y: number; frame: number } | null>(null);
  const dropped = useRef<string | null>(null);
  const previewRef = useRef(preview);
  useEffect(() => {
    previewRef.current = preview;
  }, [preview]);

  /** Put the dragged card under the finger: its resting place, shifted by where the finger is. */
  const place = useCallback(() => {
    const d = drag.current;
    const el = d && cards.current.get(d.uid);
    if (!d || !el || !listRef.current) return;
    const y = d.y - listRef.current.getBoundingClientRect().top;
    el.style.transform = `translateY(${y - (el.offsetTop + el.offsetHeight / 2)}px)`;
  }, []);

  /** Where the dragged card belongs: after every other card whose middle is above the finger. */
  const reorder = useCallback(() => {
    const d = drag.current;
    const order = previewRef.current;
    if (!d || !order || !listRef.current) return;
    const y = d.y - listRef.current.getBoundingClientRect().top;
    const others = order.filter((u) => u !== d.uid);
    const at = others.filter((u) => {
      const el = cards.current.get(u);
      return el && el.offsetTop + el.offsetHeight / 2 < y;
    }).length;
    if (order.indexOf(d.uid) !== at) {
      const next = [...others.slice(0, at), d.uid, ...others.slice(at)];
      previewRef.current = next;
      setPreview(next);
    }
    place();
  }, [place]);

  useLayoutEffect(() => place(), [preview, place]);

  const startDrag = (uid: string, e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || exercises.length < 2) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const order = exercises.map((x) => x.uid);
    previewRef.current = order;
    setPreview(order);
    drag.current = { uid, y: e.clientY, frame: 0 };
    setLifted(uid);
    // Scroll the page when the finger is near the top or bottom edge.
    const tick = () => {
      const d = drag.current;
      if (!d) return;
      const edge = d.y < 90 ? -10 : d.y > window.innerHeight - 110 ? 10 : 0;
      if (edge) {
        window.scrollBy(0, edge);
        reorder();
      }
      d.frame = requestAnimationFrame(tick);
    };
    drag.current.frame = requestAnimationFrame(tick);
  };

  const moveDrag = (e: React.PointerEvent) => {
    if (!drag.current) return;
    drag.current.y = e.clientY;
    reorder();
  };

  const endDrag = () => {
    const d = drag.current;
    if (!d) return;
    cancelAnimationFrame(d.frame);
    drag.current = null;
    const el = cards.current.get(d.uid);
    if (el) el.style.transform = "";
    const order = previewRef.current;
    // Dropped inside a superset it joins it; dragged out of one it leaves.
    if (order) setExercises((xs) => regroupAfterDrop(order.map((u) => xs.find((x) => x.uid === u)!).filter(Boolean), d.uid));
    dropped.current = d.uid;
    previewRef.current = null;
    setPreview(null);
    setLifted(null);
  };

  // After a drop the cards open up again: keep the one just moved in view.
  useLayoutEffect(() => {
    if (preview || !dropped.current) return;
    cards.current.get(dropped.current)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    dropped.current = null;
  }, [preview]);

  /** Arrow keys on the handle move a card one place (for a keyboard). */
  const nudge = (i: number, by: number) =>
    setExercises((xs) => {
      const j = i + by;
      if (j < 0 || j >= xs.length) return xs;
      const next = [...xs];
      [next[i], next[j]] = [next[j], next[i]];
      return regroupAfterDrop(next, xs[i].uid);
    });

  // Superset/circuit place of each card, in the order on screen (the dragging order while dragging).
  const shown = preview ? preview.map((u) => exercises.find((x) => x.uid === u)!).filter(Boolean) : exercises;
  const placeOf = new Map(groupPlaces(shown).map((g, k) => [shown[k].uid, g]));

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
      <input type="hidden" name="order" value={orderJson} />
      <input type="hidden" name="groups" value={groupsJson} />

      <datalist id="exercise-names">
        {names.map((n) => <option key={n} value={n} />)}
      </datalist>

      <div ref={listRef} className="relative flex flex-col gap-3">
      {exercises.map((ex, i) => {
        const prev = last[ex.name.trim().toLowerCase()];
        const hint = blockPlan[nameKey(ex.name)];
        const bp = hint?.sets.length ? hint.sets : undefined;
        const empty = ex.sets.every((x) => x.weight === "" && x.reps === "");
        const compact = !!preview;
        const isLifted = lifted === ex.uid;
        const mains = ex.sets.filter((x) => !x.drop);
        const done = mains.filter((x) => x.weight !== "" || x.reps !== "").length;
        // Each row's set number (0-based) among the working sets; a drop shares its set's number.
        const setIdx: number[] = [];
        ex.sets.forEach((x, k) => setIdx.push(k === 0 ? 0 : x.drop ? setIdx[k - 1] : setIdx[k - 1] + 1));
        const gp = isLifted ? null : (placeOf.get(ex.uid) ?? null);
        const joinUp = !!gp && gp.pos > 1;
        const joinDown = !!gp && gp.pos < gp.size;
        return (
          <section
            key={ex.uid}
            ref={(el) => {
              if (el) cards.current.set(ex.uid, el);
              else cards.current.delete(ex.uid);
            }}
            style={preview ? { order: preview.indexOf(ex.uid) } : undefined}
            className={`card relative ${compact ? "py-2.5" : "space-y-2.5"} ${isLifted ? "z-10 shadow-2xl shadow-black/60 ring-1 ring-lime-400/60" : ""} ${gp ? "border-l-2 border-l-lime-400/70" : ""} ${joinUp ? "-mt-3 rounded-t-none border-t-white/10" : ""} ${joinDown ? "rounded-b-none" : ""}`}
          >
            {gp?.pos === 1 && !compact && (
              <p className="text-xs font-semibold text-lime-400">
                {gp.size === 2 ? `Superset ${gp.letter}` : `Circuit ${gp.letter}`}
                <span className="font-normal text-zinc-400">
                  {gp.size === 2 ? " · one set of each, then repeat" : ` · ${gp.size} exercises, one set of each per round`}
                </span>
              </p>
            )}
            <div className={`flex gap-2 ${compact ? "items-center" : "items-start"}`}>
              {exercises.length > 1 && (
                <button
                  type="button"
                  onPointerDown={(e) => startDrag(ex.uid, e)}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onLostPointerCapture={endDrag}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                      e.preventDefault();
                      nudge(i, e.key === "ArrowUp" ? -1 : 1);
                    }
                  }}
                  aria-label={`Move ${ex.name || "exercise"} (drag, or use the arrow keys)`}
                  className={`-ml-1 flex w-7 shrink-0 touch-none select-none items-center justify-center rounded-lg text-lg leading-none ${isLifted ? "cursor-grabbing text-lime-400" : "cursor-grab text-zinc-600 active:text-zinc-300"} h-8`}
                >
                  ⠿
                </button>
              )}
              {gp && <span className={`shrink-0 text-sm font-bold tabular-nums text-lime-400 ${compact ? "" : "mt-1.5"}`}>{gp.letter}{gp.pos}</span>}
              {compact ? (
                <p className="min-w-0 flex-1 truncate font-semibold">
                  {ex.name || "New exercise"}
                  <span className="ml-2 text-sm font-normal text-zinc-500">
                    {done ? `${done}/${mains.length} sets` : `${mains.length} ${mains.length === 1 ? "set" : "sets"}`}
                  </span>
                </p>
              ) : (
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
                {ex.note === "" && !openNotes.has(ex.uid) ? (
                  <button type="button" onClick={() => setOpenNotes((o) => new Set(o).add(ex.uid))} className="mt-0.5 text-sm text-zinc-500 active:text-zinc-300">
                    + Note
                  </button>
                ) : (
                  <textarea
                    value={ex.note}
                    autoFocus={openNotes.has(ex.uid) && ex.note === ""}
                    onChange={(e) => update(i, (d) => ({ ...d, note: e.target.value }))}
                    onBlur={() => ex.note.trim() === "" && setOpenNotes((o) => { const n = new Set(o); n.delete(ex.uid); return n; })}
                    rows={Math.min(4, Math.max(1, Math.ceil(ex.note.length / 38)))}
                    placeholder="Note, e.g. felt strong, belt on last set"
                    className="mt-1.5 w-full resize-none rounded-lg bg-white/5 px-2.5 py-1.5 text-sm text-zinc-200 outline-none placeholder:text-zinc-600 focus:bg-white/10"
                    maxLength={500}
                  />
                )}
              </div>
              )}
              {!compact && (
                <button
                  type="button"
                  onClick={() => setExercises((xs) => (xs.length > 1 ? tidy(xs.filter((_, j) => j !== i)) : [blank()]))}
                  className="px-1 text-xl text-zinc-600 active:text-rose-400"
                  aria-label="Remove exercise"
                >
                  ×
                </button>
              )}
            </div>

            {!compact && hint && (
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

            {!compact && prev && prev.day !== day && (
              <div className="flex items-center justify-between gap-2 text-sm text-zinc-400">
                <span className="min-w-0">
                  <span className="block truncate">Last time: {setText(prev.sets)}</span>
                  {prev.note && <span className="block truncate text-xs italic text-zinc-500">“{prev.note}”</span>}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    update(i, (d) => ({
                      ...d,
                      sets: prev.sets.map((s) => ({ weight: s.weight?.toString() ?? "", reps: s.reps?.toString() ?? "", ...(s.drop ? { drop: true } : {}) })),
                    }))
                  }
                  className="shrink-0 rounded-lg bg-white/5 px-2.5 py-1 text-xs font-medium text-lime-400"
                >
                  Same again
                </button>
              </div>
            )}

            {!compact && (
            <>
            <div className="grid grid-cols-[2rem_1fr_1fr_2rem] items-center gap-2 text-xs text-zinc-500">
              <span className="text-center">Set</span>
              <span>kg</span>
              <span>Reps</span>
              <span />
            </div>
            {ex.sets.map((s, k) => {
              const filled = s.weight !== "" || s.reps !== "";
              const n = setIdx[k];
              // A drop's suggested weight: about 80% of the row above, to the nearest 2.5 kg.
              const above = k > 0 ? parseFloat((ex.sets[k - 1].weight || "").replace(",", ".")) : NaN;
              const dropHint = Number.isFinite(above) && above > 0 ? String(Math.round((above * 0.8) / 2.5) * 2.5) : "kg";
              return (
                <div key={k} className={`grid grid-cols-[2rem_1fr_1fr_2rem] items-center gap-2 ${s.drop ? "-mt-1" : ""}`}>
                  {/* Tap the set number to mark it as a drop from the set above (and tap again to undo). */}
                  <button
                    type="button"
                    disabled={k === 0}
                    onClick={() => setRow(i, k, { drop: !s.drop })}
                    aria-label={s.drop ? `Drop set: tap to make it set ${setIdx[k - 1] + 2}` : `Set ${n + 1}: tap to mark as a drop set`}
                    aria-pressed={!!s.drop}
                    className={`flex h-9 flex-col items-center justify-center rounded-lg leading-none ${k === 0 ? "" : "bg-white/5 active:bg-white/10"} ${
                      s.drop ? (filled ? "text-amber-400" : "text-amber-400/50") : filled ? "text-lime-400" : "text-zinc-500"
                    }`}
                  >
                    {s.drop ? (
                      <>
                        <span className="text-xs">↘</span>
                        <span className="text-[10px] font-semibold">drop</span>
                      </>
                    ) : (
                      <span className="text-sm font-medium">{n + 1}</span>
                    )}
                  </button>
                  <input
                    inputMode="decimal"
                    value={s.weight}
                    onChange={(e) => setRow(i, k, { weight: e.target.value })}
                    placeholder={s.drop ? dropHint : bp?.[n]?.weight != null ? String(bp[n].weight) : ex.weightHint || (k > 0 && ex.sets[k - 1].weight) || "kg"}
                    aria-label={s.drop ? `Drop set ${n + 1} kg` : `Set ${n + 1} kg`}
                    className={`input py-2.5 text-center tabular-nums ${s.drop ? "border-amber-400/30" : ""}`}
                  />
                  <input
                    inputMode="numeric"
                    value={s.reps}
                    onChange={(e) => setRow(i, k, { reps: e.target.value })}
                    placeholder={s.drop ? "reps" : bp?.[n]?.reps != null ? String(bp[n].reps) : ex.repsList?.[n] || ex.repsHint || "reps"}
                    aria-label={s.drop ? `Drop set ${n + 1} reps` : `Set ${n + 1} reps`}
                    className={`input py-2.5 text-center tabular-nums ${s.drop ? "border-amber-400/30" : ""}`}
                  />
                  <button
                    type="button"
                    onClick={() => update(i, (d) => ({ ...d, sets: d.sets.length > 1 ? d.sets.filter((_, m) => m !== k).map((x, m) => (m === 0 && x.drop ? { weight: x.weight, reps: x.reps } : x)) : d.sets }))}
                    className="text-lg text-zinc-600 active:text-rose-400"
                    aria-label={s.drop ? "Remove drop set" : "Remove set"}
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
                const src = ex.sets.findLastIndex((x) => !x.drop && (x.weight !== "" || x.reps !== ""));
                const canFill = src >= 0 && ex.sets.slice(src + 1).some((x) => !x.drop && x.weight === "" && x.reps === "");
                if (!canFill) return null;
                const fixedReps = /^\d+$/.test(ex.repsHint) ? ex.repsHint : "";
                const repsFor = (m: number) => {
                  const n = setIdx[m];
                  return (bp?.[n]?.reps != null ? String(bp[n].reps) : "") || ex.repsList?.[n] || ex.sets[src].reps || fixedReps;
                };
                const targets = ex.sets.map((x, m) => m > src && !x.drop && x.weight === "" && x.reps === "");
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
                              ? { ...x, reps: (bp?.[setIdx[m]]?.reps != null ? String(bp[setIdx[m]].reps) : "") || ex.repsList?.[setIdx[m]] || fixedReps }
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
                onClick={() =>
                  update(i, (d) => {
                    const lastMain = d.sets.findLast((x) => !x.drop);
                    return { ...d, sets: [...d.sets, { weight: lastMain?.weight ?? "", reps: lastMain?.reps ?? "" }] };
                  })
                }
                className="flex-1 rounded-xl border border-dashed border-white/10 py-2 text-sm text-zinc-400 active:bg-white/5"
              >
                + Add set
              </button>
            </div>
            </>
            )}
            {!compact && i < exercises.length - 1 && (
              <button
                type="button"
                onClick={() => setExercises((xs) => toggleLink(xs, i))}
                aria-label={joinDown ? `Unlink ${ex.name || "this exercise"} from the next one` : `Superset ${ex.name || "this exercise"} with the next one`}
                className={`absolute -bottom-3.5 left-1/2 z-[5] flex h-7 -translate-x-1/2 items-center gap-1 rounded-full border px-2.5 text-xs font-medium active:scale-95 ${joinDown ? "border-lime-400/50 bg-zinc-900 text-lime-400" : "border-white/10 bg-zinc-950 text-zinc-500"}`}
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
                  <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
                </svg>
                {joinDown ? "Linked" : "Link"}
              </button>
            )}
          </section>
        );
      })}
      </div>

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
