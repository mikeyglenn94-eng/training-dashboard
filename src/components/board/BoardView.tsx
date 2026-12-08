"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cellSets, counts, topTarget, type Board, type BoardLift, type Top } from "@/lib/board-core";
import { deleteBoard, deleteLift, moveLift, newBoard, saveBoardInfo, saveCell, saveLift } from "@/app/strength/actions";

type Edit =
  | { type: "cell"; lift: BoardLift; week: number }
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

  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm text-zinc-400">Tap a week to set the scheme and target.</p>
        <button onClick={() => setEdit({ type: "board" })} className="text-sm font-medium text-lime-400">
          Block
        </button>
      </div>

      <div className="space-y-3">
        {board.lifts.map((l) => (
          <section key={l.id} className="card">
            <button onClick={() => setEdit({ type: "lift", lift: l })} className="mb-2.5 flex w-full items-baseline justify-between text-left">
              <span className="font-semibold">{l.name}</span>
              <span className="text-xs text-zinc-500">Edit</span>
            </button>
            <LiftWeeks lift={l} tops={actuals[l.id] ?? []} week={week} onTap={(w) => setEdit({ type: "cell", lift: l, week: w })} />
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

      {edit?.type === "cell" && (
        <CellSheet board={board} lift={edit.lift} week={edit.week} top={actuals[edit.lift.id]?.[edit.week - 1] ?? null} onClose={() => setEdit(null)} />
      )}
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

function CellSheet({ board, lift, week, top, onClose }: { board: Board; lift: BoardLift; week: number; top: Top | null; onClose: () => void }) {
  const c = lift.cells[week - 1] ?? { scheme: "", target: "" };
  const [scheme, setScheme] = useState(c.scheme);
  const [target, setTarget] = useState(c.target);
  const [rest, setRest] = useState(false);
  const [pending, start] = useTransition();
  const prev = week > 1 ? lift.cells[week - 2] : null;
  const save = () =>
    start(async () => {
      await saveCell(board.id, lift.id, week, { scheme, target }, rest);
      onClose();
    });
  return (
    <Sheet title={`${lift.name} · Week ${week}`} onClose={onClose}>
      <div className="space-y-3">
        <label className="block text-sm text-zinc-400">
          Rep scheme
          <input value={scheme} onChange={(e) => setScheme(e.target.value)} placeholder="e.g. 5x5 or 10/8/6/4" className="input mt-1" maxLength={40} autoFocus />
        </label>
        <label className="block text-sm text-zinc-400">
          Target kg
          <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="e.g. 100, or per set 80/90/100/110" className="input mt-1" maxLength={40} inputMode="text" />
        </label>
        {prev && (prev.scheme || prev.target) && !scheme && !target && (
          <button type="button" onClick={() => (setScheme(prev.scheme), setTarget(prev.target))} className="text-sm text-lime-400">
            Same as week {week - 1} ({[prev.scheme, prev.target].filter(Boolean).join(" @ ")})
          </button>
        )}
        {week < board.weeks && (
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input type="checkbox" checked={rest} onChange={(e) => setRest(e.target.checked)} className="h-4 w-4 accent-lime-400" />
            Copy to weeks {week + 1}–{board.weeks} too
          </label>
        )}
        <div className="rounded-xl bg-white/5 px-3 py-2.5 text-sm">
          <p className="text-zinc-400">Logged this week</p>
          {top ? (
            <p className="mt-0.5">
              <span className="font-semibold">
                {top.weight} kg{top.reps ? ` × ${top.reps}` : ""}
              </span>{" "}
              <span className="text-zinc-500">heaviest, {fmtDay(top.day)}</span>
              <span className="mt-0.5 block text-zinc-400">{top.sets}</span>
            </p>
          ) : (
            <p className="mt-0.5 text-zinc-500">Nothing yet</p>
          )}
        </div>
        <button onClick={save} disabled={pending} className="btn-primary w-full disabled:opacity-50">
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
    </Sheet>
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
