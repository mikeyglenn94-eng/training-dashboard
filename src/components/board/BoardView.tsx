"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cellSets, counts, topTarget, type Board, type BoardLift, type Top } from "@/lib/board-core";
import { deleteBoard, deleteLift, moveLift, newBoard, saveBoardInfo, saveCell, saveLift } from "@/app/strength/actions";

type Edit =
  | { type: "lift"; lift: BoardLift | null }
  | { type: "board" }
  | null;

const fmtDay = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Green when a logged set reached its target weight, amber when close (95%+), red when short. */
function tone(done: number | null, target: number | null) {
  if (done == null || target == null) return "text-zinc-300";
  return done >= target ? "text-lime-400" : done >= target * 0.95 ? "text-amber-400" : "text-rose-400";
}

const setText = (x: { weight: number | null; reps: number | null }) =>
  x.reps != null && x.weight != null ? `${x.reps}×${x.weight}` : x.weight != null ? `${x.weight}` : x.reps != null ? `${x.reps}` : "–";

/**
 * One row per week, one column per set: the target ("10×100") on top and what was logged for that set
 * underneath, coloured against the target. Weeks whose scheme can't be split into sets show the text.
 */
function LiftWeeks({ lift, tops, week, onTap }: { lift: BoardLift; tops: (Top | null)[]; week: number; onTap: (w: number) => void }) {
  const plans = lift.cells.map((c) => cellSets(c));
  const n = Math.min(8, Math.max(1, ...plans.map((p) => p.length), ...tops.map((t, i) => (plans[i].length ? 0 : (t?.list.length ?? 0)))));
  const grid = { gridTemplateColumns: `1.75rem repeat(${n}, minmax(0, 1fr))` };
  const small = n > 5 ? "text-[11px]" : "text-[13px]";
  return (
    <div className="space-y-1">
      {lift.cells.map((c, i) => {
        const w = i + 1;
        const plan = plans[i];
        const top = tops[i] ?? null;
        const logged = top?.list ?? [];
        const empty = !c.scheme.trim() && !c.target.trim();
        return (
          <button
            key={i}
            onClick={() => onTap(w)}
            className={`grid w-full items-center gap-x-1 rounded-lg py-1.5 pr-1 text-center active:bg-white/10 ${w === week ? "bg-lime-400/10 ring-1 ring-lime-400/50" : "bg-white/[0.04]"}`}
            style={grid}
          >
            <span className={`text-[11px] font-semibold ${w === week ? "text-lime-400" : "text-zinc-500"}`}>W{w}</span>
            {plan.length ? (
              Array.from({ length: n }, (_, k) => {
                const t = plan[k];
                const d = logged[k];
                return (
                  <span key={k} className="min-w-0 leading-tight">
                    <span className={`block truncate font-semibold tabular-nums ${small} ${t ? "" : "text-zinc-700"}`}>{t ? setText(t) : ""}</span>
                    {d && <span className={`block truncate text-[11px] tabular-nums ${tone(d.weight, t?.weight ?? null)}`}>{setText(d)}</span>}
                  </span>
                );
              })
            ) : (
              <span className="min-w-0 text-left leading-tight" style={{ gridColumn: `span ${n}` }}>
                <span className={`block truncate pl-1 ${small} ${empty ? "text-zinc-600" : "font-semibold"}`}>
                  {empty ? "Tap to add" : [c.scheme, c.target && `@ ${c.target}`].filter(Boolean).join(" ")}
                </span>
                {logged.length > 0 && (
                  <span className={`block truncate pl-1 text-[11px] tabular-nums ${tone(top!.weight, topTarget(c.target))}`}>{logged.map(setText).join("  ")}</span>
                )}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Inline editor for one lift: scheme and target boxes for every week, saved as you leave each box.
 * Enter jumps to the next box; the arrow copies a week to all the weeks after it.
 */
function LiftEditor({
  lift,
  week,
  focusWeek,
  save,
}: {
  lift: BoardLift;
  week: number;
  focusWeek: number;
  save: (week: number, cell: { scheme: string; target: string }, rest: boolean) => void;
}) {
  const [cells, setCells] = useState(lift.cells.map((c) => ({ ...c })));
  const saved = useRef(lift.cells.map((c) => ({ ...c })));
  const box = useRef<HTMLDivElement>(null);
  const commit = (i: number) => {
    const c = { scheme: cells[i].scheme.trim(), target: cells[i].target.trim() };
    if (c.scheme === saved.current[i].scheme && c.target === saved.current[i].target) return;
    saved.current[i] = c;
    save(i + 1, c, false);
  };
  const copyDown = (i: number) => {
    const c = { scheme: cells[i].scheme.trim(), target: cells[i].target.trim() };
    setCells((cs) => cs.map((x, j) => (j >= i ? { ...c } : x)));
    for (let j = i; j < cells.length; j++) saved.current[j] = { ...c };
    save(i + 1, c, true);
  };
  const next = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const all = [...(box.current?.querySelectorAll("input") ?? [])];
    const k = all.indexOf(e.currentTarget);
    (all[k + 1] ?? e.currentTarget).focus();
    if (!all[k + 1]) e.currentTarget.blur();
  };
  const set = (i: number, field: "scheme" | "target", v: string) => setCells((cs) => cs.map((x, j) => (j === i ? { ...x, [field]: v } : x)));
  return (
    <div ref={box} className="space-y-1">
      <div className="grid grid-cols-[1.75rem_1fr_1.25fr_2rem] gap-1 px-0.5 text-[10px] uppercase tracking-wider text-zinc-500">
        <span />
        <span className="pl-1">Scheme</span>
        <span className="pl-1">Target kg</span>
        <span />
      </div>
      {cells.map((c, i) => {
        const w = i + 1;
        return (
          <div key={i} className={`grid grid-cols-[1.75rem_1fr_1.25fr_2rem] items-center gap-1 rounded-lg p-0.5 ${w === week ? "bg-lime-400/10" : ""}`}>
            <span className={`text-center text-[11px] font-semibold ${w === week ? "text-lime-400" : "text-zinc-500"}`}>W{w}</span>
            <input
              value={c.scheme}
              onChange={(e) => set(i, "scheme", e.target.value)}
              onBlur={() => commit(i)}
              onKeyDown={next}
              autoFocus={w === focusWeek}
              placeholder={i === 0 ? "5x5" : cells[i - 1].scheme || "5x5"}
              enterKeyHint="next"
              maxLength={40}
              className="min-w-0 rounded-lg bg-white/[0.06] px-2 py-1.5 text-base tabular-nums outline-none placeholder:text-zinc-700 focus:bg-white/10 focus:ring-1 focus:ring-lime-400/60"
            />
            <input
              value={c.target}
              onChange={(e) => set(i, "target", e.target.value)}
              onBlur={() => commit(i)}
              onKeyDown={next}
              placeholder={i === 0 ? "100 or 80/90/100" : cells[i - 1].target || "kg"}
              enterKeyHint="next"
              inputMode="decimal"
              maxLength={40}
              className="min-w-0 rounded-lg bg-white/[0.06] px-2 py-1.5 text-base tabular-nums outline-none placeholder:text-zinc-700 focus:bg-white/10 focus:ring-1 focus:ring-lime-400/60"
            />
            {w < cells.length ? (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => copyDown(i)}
                disabled={!c.scheme.trim() && !c.target.trim()}
                className="flex h-8 items-center justify-center rounded-lg text-zinc-400 active:bg-white/10 disabled:opacity-20"
                aria-label={`Copy week ${w} to the weeks after`}
                title="Copy to the weeks after"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 4v13M6 11l6 6 6-6M5 21h14" />
                </svg>
              </button>
            ) : (
              <span />
            )}
          </div>
        );
      })}
      <p className="px-1 pt-1 text-xs text-zinc-500">Saves as you go. ↓ copies a week to the rest of the block.</p>
    </div>
  );
}

export default function BoardView({
  board,
  actuals,
  week,
  names,
  boards,
}: {
  board: Board;
  actuals: Record<string, (Top | null)[]>;
  week: number;
  names: string[];
  boards: { id: number; name: string; startDay: string; weeks: number }[];
}) {
  const [edit, setEdit] = useState<Edit>(null);
  // Inline editing: one lift at a time, saved field by field (in order, so saves never overwrite each other).
  const [editing, setEditing] = useState<{ lift: string; week: number } | null>(null);
  const [saving, setSaving] = useState<"" | "saving" | "saved" | "failed">("");
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const enqueue = (fn: () => Promise<unknown>) => {
    pending.current++;
    setSaving("saving");
    queue.current = queue.current
      .then(fn)
      .then(() => --pending.current || setSaving("saved"))
      .catch(() => (pending.current--, setSaving("failed")));
  };

  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm text-zinc-400">
          {saving === "saving" ? "Saving…" : saving === "saved" ? "Saved" : saving === "failed" ? <span className="text-rose-400">Couldn&apos;t save, try again</span> : "Tap a week to fill it in."}
        </p>
        <button onClick={() => setEdit({ type: "board" })} className="text-sm font-medium text-lime-400">
          Block
        </button>
      </div>

      <div className="space-y-3">
        {board.lifts.map((l) => (
          <section key={l.id} className="card">
            <div className="mb-2.5 flex items-baseline justify-between">
              <button onClick={() => setEdit({ type: "lift", lift: l })} className="font-semibold">
                {l.name}
              </button>
              {editing?.lift === l.id ? (
                <button onClick={() => setEditing(null)} className="rounded-lg bg-lime-400 px-3 py-1 text-sm font-semibold text-zinc-950">
                  Done
                </button>
              ) : (
                <button onClick={() => setEditing({ lift: l.id, week: Math.min(Math.max(week, 1), board.weeks) })} className="text-sm text-lime-400">
                  Edit
                </button>
              )}
            </div>
            {editing?.lift === l.id ? (
              <LiftEditor
                key={l.id}
                lift={l}
                week={week}
                focusWeek={editing.week}
                save={(w, cell, rest) => enqueue(() => saveCell(board.id, l.id, w, cell, rest))}
              />
            ) : (
              <LiftWeeks lift={l} tops={actuals[l.id] ?? []} week={week} onTap={(w) => setEditing({ lift: l.id, week: w })} />
            )}
          </section>
        ))}
      </div>

      <button onClick={() => setEdit({ type: "lift", lift: null })} className="mt-3 w-full rounded-2xl border border-dashed border-white/15 py-3 text-sm text-zinc-400 active:bg-white/5">
        + Add lift
      </button>

      <p className="mt-3 px-1 text-xs leading-relaxed text-zinc-500">
        Each week shows the target for every set (reps × kg) and underneath what you logged for that set:{" "}
        <span className="text-lime-400">hit</span>, <span className="text-amber-400">close</span>, <span className="text-rose-400">short</span>.
      </p>

      {edit?.type === "lift" && <LiftSheet board={board} lift={edit.lift} names={names} onClose={() => setEdit(null)} />}
      {edit?.type === "board" && <BoardSheet board={board} boards={boards} onClose={() => setEdit(null)} />}
    </>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/60" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="mx-auto max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-white/10 bg-zinc-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="px-2 text-2xl text-zinc-500" aria-label="Close">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function LiftSheet({ board, lift, names, onClose }: { board: Board; lift: BoardLift | null; names: string[]; onClose: () => void }) {
  const [name, setName] = useState(lift?.name ?? "");
  const [match, setMatch] = useState<string[]>(lift?.match ?? []);
  const [pending, start] = useTransition();
  const auto = names.filter((n) => counts({ name, match: [] }, n));
  const others = names.filter((n) => !auto.includes(n));
  const toggle = (n: string) => setMatch((m) => (m.includes(n) ? m.filter((x) => x !== n) : [...m, n]));
  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      await fn();
      onClose();
    });
  return (
    <Sheet title={lift ? "Edit lift" : "Add lift"} onClose={onClose}>
      <div className="space-y-3">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Front squat" className="input" maxLength={60} autoFocus={!lift} />
        <div>
          <p className="mb-1.5 text-sm text-zinc-400">Logged exercises that count for it</p>
          {auto.length > 0 && <p className="mb-2 text-sm text-zinc-300">Automatically: {auto.join(", ")}</p>}
          <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
            {others.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => toggle(n)}
                className={`rounded-full border px-3 py-1 text-sm ${match.includes(n) ? "border-lime-400 bg-lime-400/15 text-lime-300" : "border-white/10 text-zinc-400"}`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        <button onClick={() => run(() => saveLift(board.id, { id: lift?.id, name, match }))} disabled={pending || !name.trim()} className="btn-primary w-full disabled:opacity-50">
          {pending ? "Saving…" : "Save"}
        </button>
        {lift && (
          <div className="flex gap-2">
            <button onClick={() => run(() => moveLift(board.id, lift.id, -1))} className="flex-1 rounded-xl border border-white/10 py-2 text-sm text-zinc-300">
              Move up
            </button>
            <button onClick={() => run(() => moveLift(board.id, lift.id, 1))} className="flex-1 rounded-xl border border-white/10 py-2 text-sm text-zinc-300">
              Move down
            </button>
            <button
              onClick={() => confirm(`Remove ${lift.name} from the board?`) && run(() => deleteLift(board.id, lift.id))}
              className="flex-1 rounded-xl border border-rose-400/30 py-2 text-sm text-rose-400"
            >
              Remove
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

function BoardSheet({ board, boards, onClose }: { board: Board; boards: { id: number; name: string; startDay: string; weeks: number }[]; onClose: () => void }) {
  const [name, setName] = useState(board.name);
  const [startDay, setStartDay] = useState(board.startDay);
  const [weeks, setWeeks] = useState(String(board.weeks));
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Sheet title="Block" onClose={onClose}>
      <div className="space-y-3">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="input" maxLength={60} />
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm text-zinc-400">
            Starts (Monday)
            <input type="date" value={startDay} onChange={(e) => setStartDay(e.target.value)} className="input mt-1" />
          </label>
          <label className="text-sm text-zinc-400">
            Weeks
            <input value={weeks} onChange={(e) => setWeeks(e.target.value)} inputMode="numeric" className="input mt-1" />
          </label>
        </div>
        <button
          onClick={() => start(async () => (await saveBoardInfo(board.id, { name, startDay, weeks: Number(weeks) }), onClose()))}
          disabled={pending}
          className="btn-primary w-full disabled:opacity-50"
        >
          Save
        </button>
        <button
          onClick={() =>
            confirm("Start a new block with the same lifts and empty weeks?") &&
            start(async () => {
              const id = await newBoard();
              onClose();
              router.push(`/strength?id=${id}`);
            })
          }
          disabled={pending}
          className="w-full rounded-xl border border-white/10 py-2.5 text-sm font-medium text-zinc-200"
        >
          Start next block
        </button>
        {boards.length > 1 && (
          <div>
            <p className="label mb-1.5">All blocks</p>
            <ul className="divide-y divide-white/5">
              {boards.map((x) => (
                <li key={x.id}>
                  <Link href={`/strength?id=${x.id}`} onClick={onClose} className={`flex justify-between py-2 text-sm ${x.id === board.id ? "text-lime-400" : "text-zinc-300"}`}>
                    <span>{x.name}</span>
                    <span className="text-zinc-500">
                      {fmtDay(x.startDay)} · {x.weeks} wks
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {boards.length > 1 && (
          <button
            onClick={() => confirm(`Delete "${board.name}"?`) && start(async () => (await deleteBoard(board.id), onClose(), router.push("/strength")))}
            className="w-full py-2 text-sm text-rose-400"
          >
            Delete this block
          </button>
        )}
      </div>
    </Sheet>
  );
}
