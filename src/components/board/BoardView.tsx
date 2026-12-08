"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { counts, topTarget, type Board, type BoardLift, type Cell, type Top } from "@/lib/board-core";
import { deleteBoard, deleteLift, moveLift, newBoard, saveBoardInfo, saveCell, saveLift } from "@/app/strength/actions";

type Edit =
  | { type: "cell"; lift: BoardLift; week: number }
  | { type: "lift"; lift: BoardLift | null }
  | { type: "board" }
  | null;

const fmtDay = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Green when the heaviest set reached the top target, amber when close (95%+), red when short. */
function tone(top: Top | null, c: Cell | undefined) {
  const t = c ? topTarget(c.target) : null;
  if (!top || !t) return "text-zinc-300";
  return top.weight >= t ? "text-lime-400" : top.weight >= t * 0.95 ? "text-amber-400" : "text-rose-400";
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
  const cols = { gridTemplateColumns: `repeat(${board.weeks}, minmax(46px, 1fr))` };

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
            <div className="-mx-1 overflow-x-auto px-1">
              <div className="grid gap-1" style={cols}>
                {l.cells.map((c, i) => {
                  const w = i + 1;
                  const top = actuals[l.id]?.[i] ?? null;
                  const t = topTarget(c.target);
                  return (
                    <button
                      key={i}
                      onClick={() => setEdit({ type: "cell", lift: l, week: w })}
                      className={`rounded-lg px-0.5 pb-1.5 pt-1 text-center active:bg-white/10 ${w === week ? "bg-lime-400/10 ring-1 ring-lime-400/50" : "bg-white/[0.04]"}`}
                    >
                      <p className={`text-[10px] font-medium ${w === week ? "text-lime-400" : "text-zinc-500"}`}>W{w}</p>
                      <p className="truncate text-[11px] text-zinc-400">{c.scheme || "·"}</p>
                      <p className="text-[15px] font-bold leading-tight tabular-nums">{t ?? <span className="text-zinc-700">–</span>}</p>
                      <p className={`truncate text-[10px] tabular-nums ${tone(top, c)}`}>
                        {top ? `${top.weight}${top.reps ? `×${top.reps}` : ""}` : w < week ? <span className="text-zinc-700">–</span> : " "}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        ))}
      </div>

      <button onClick={() => setEdit({ type: "lift", lift: null })} className="mt-3 w-full rounded-2xl border border-dashed border-white/15 py-3 text-sm text-zinc-400 active:bg-white/5">
        + Add lift
      </button>

      <p className="mt-3 px-1 text-xs leading-relaxed text-zinc-500">
        Each week shows the scheme, the target (heaviest weight) and underneath the heaviest set you logged that week:{" "}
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
