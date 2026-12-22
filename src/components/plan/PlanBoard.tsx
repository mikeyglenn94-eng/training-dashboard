"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "@/components/AppLink";
import { kindInfo } from "@/lib/sports";
import type { Cell } from "@/lib/board-core";
import { dayLoad, planWarnings, weekTotals, WEEKDAYS, type PlanItem, type Template } from "@/lib/planner-core";
import { movePlanned } from "@/app/actions";
import {
  clearDraftsAction,
  deleteDraftAction,
  deleteTemplateAction,
  fillWeekAction,
  moveDraftAction,
  publishWeekAction,
  repeatWeekAction,
  saveDraftAction,
  saveTemplateAction,
  type TemplateInput,
} from "@/app/plan/actions";

type Day = { day: string; name: string; date: string };
type Block = { id: number; name: string; week: number; weeks: number; startDay: string; lifts: { id: string; name: string; cells: Cell[] }[] };

const keyOf = (i: Pick<PlanItem, "id" | "draft">) => `${i.draft ? "d" : "p"}${i.id}`;

export default function PlanBoard(props: {
  monday: string;
  today: string;
  days: Day[];
  items: PlanItem[];
  templates: Template[];
  block: Block | null;
  lifts: { id: string; name: string }[];
  lastWeek: { km: number; planned: number };
  nextMonday: PlanItem[];
  prev: string;
  next: string;
}) {
  const { monday, days, block } = props;
  // Moves show straight away, and the server's copy takes over again when it arrives.
  const [items, setItems] = useState(props.items);
  const [seen, setSeen] = useState(props.items);
  if (seen !== props.items) {
    setSeen(props.items);
    setItems(props.items);
  }
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState<PlanItem | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const drafts = items.filter((i) => i.draft);
  const dayName = (d: string) => days.find((x) => x.day === d)?.name ?? d;
  const totals = useMemo(() => weekTotals(days.map((d) => d.day), items), [days, items]);
  const warnings = useMemo(
    () => planWarnings(days.map((d) => d.day), items, { dayName: (d) => `${dayName(d)} ${days.find((x) => x.day === d)?.date ?? ""}`.trim(), lastWeekKm: props.lastWeek.km, nextMonday: props.nextMonday }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [days, items, props.lastWeek.km, props.nextMonday],
  );

  function move(item: PlanItem, day: string) {
    if (item.day === day) return;
    setItems((list) => list.map((i) => (keyOf(i) === keyOf(item) ? { ...i, day } : i)));
    start(async () => {
      if (item.draft) await moveDraftAction(item.id, day);
      else await movePlanned(item.id, day);
    });
  }

  function fill() {
    setMsg("");
    start(async () => {
      const r = await fillWeekAction(monday);
      setMsg(
        r.made
          ? `Drafted ${r.made} lifting ${r.made === 1 ? "session" : "sessions"}${r.block ? ` from ${r.block}` : " (no block covers this week, so no numbers)"}.${r.skipped.length ? ` Already on the calendar: ${r.skipped.join(", ")}.` : ""}`
          : r.skipped.length
            ? `Nothing to draft: ${r.skipped.join(", ")} ${r.skipped.length === 1 ? "is" : "are"} already on the calendar.`
            : "No saved sessions yet. Add one under Your sessions.",
      );
    });
  }

  function publish() {
    setMsg("");
    start(async () => {
      const n = await publishWeekAction(monday);
      setMsg(`${n} ${n === 1 ? "session" : "sessions"} added to the calendar.`);
    });
  }

  return (
    <div className="space-y-4">
      {/* Week and actions */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex items-center justify-between rounded-xl bg-zinc-900 p-1 text-sm">
          <Link href={`/plan?week=${props.prev}`} className="rounded-lg px-3 py-1.5 text-zinc-300 hover:bg-white/5" aria-label="Previous week">‹ Week before</Link>
          <Link href={`/plan?week=${props.next}`} className="rounded-lg px-3 py-1.5 text-zinc-300 hover:bg-white/5" aria-label="Next week">Week after ›</Link>
        </div>
        <div className="flex flex-1 gap-2 sm:justify-end">
          <button onClick={fill} disabled={pending} className="btn-ghost flex-1 px-3 py-2 text-sm disabled:opacity-50 sm:flex-none">
            {drafts.length ? "Redo from the Block" : "Fill lifting from the Block"}
          </button>
          {drafts.length > 0 && (
            <>
              <button onClick={() => start(() => clearDraftsAction(monday))} disabled={pending} className="btn-ghost px-3 py-2 text-sm disabled:opacity-50">
                Clear
              </button>
              <button onClick={publish} disabled={pending} className="btn-primary flex-1 px-3 py-2 text-sm disabled:opacity-50 sm:flex-none">
                Publish {drafts.length} {drafts.length === 1 ? "draft" : "drafts"}
              </button>
            </>
          )}
        </div>
      </div>
      {msg && <p className="rounded-xl bg-lime-400/10 px-3 py-2 text-sm text-lime-200">{msg}</p>}

      {/* The week's numbers and anything worth a second look, above the week */}
      <div className="grid gap-3 lg:grid-cols-[auto_minmax(0,1fr)]">
        <section className="card py-3">
          <div className="grid grid-cols-6 gap-2 text-center">
            <Fig label="Run km" value={totals.runKm ? String(Math.round(totals.runKm * 10) / 10) : "-"} sub={props.lastWeek.km ? `last wk ${Math.round(props.lastWeek.km)}` : ""} />
            <Fig label="Runs" value={String(totals.runs)} />
            <Fig label="Lifts" value={String(totals.lifts)} />
            <Fig label="WODs" value={String(totals.wods)} />
            <Fig label="Hard" value={String(totals.hardDays)} sub="days" />
            <Fig label="Rest" value={String(totals.restDays)} sub="days" />
          </div>
        </section>
        <section className={`card py-3 ${warnings.length ? "border-amber-400/30" : ""}`}>
          <h2 className="label mb-1.5">Worth a look</h2>
          {warnings.length ? (
            <ul className="list-disc space-y-1 pl-4 text-sm text-amber-200">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          ) : (
            <p className="text-sm text-zinc-400">Nothing stands out.</p>
          )}
        </section>
      </div>

      <div className="space-y-4">
        <div className="min-w-0 space-y-4">
          {/* The week: one column per day on a big screen, a list on a phone */}
          <div className="grid gap-2 lg:grid-cols-7">
            {days.map((d) => {
              const list = items.filter((i) => i.day === d.day);
              const load = dayLoad(list);
              return (
                <div
                  key={d.day}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOver(d.day);
                  }}
                  onDragLeave={() => setOver((o) => (o === d.day ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setOver(null);
                    const k = e.dataTransfer.getData("text/plain");
                    const item = items.find((i) => keyOf(i) === k);
                    if (item) move(item, d.day);
                  }}
                  className={`flex min-h-24 min-w-0 flex-col rounded-2xl border p-2 transition lg:min-h-72 ${over === d.day ? "border-lime-400/60 bg-lime-400/5" : "border-white/5 bg-zinc-900/50"}`}
                >
                  <div className="mb-1.5 flex items-start justify-between gap-1 px-1">
                    <p className={`text-sm font-semibold leading-tight ${d.day === props.today ? "text-lime-400" : ""}`}>
                      {d.name} <span className="font-normal text-zinc-500 lg:block lg:text-xs">{d.date}</span>
                    </p>
                    <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${list.length === 0 ? "text-zinc-500" : load.hardRun || load.wod || load.legs ? "bg-rose-400/10 text-rose-300" : ""}`}>
                      {list.length === 0 ? "Rest" : load.hardRun || load.wod || load.legs ? "Hard" : ""}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5">
                    {list.map((i) => (
                      <button
                        key={keyOf(i)}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/plain", keyOf(i));
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onClick={() => setOpen(i)}
                        className={`w-full min-w-0 cursor-grab break-words rounded-xl px-2.5 py-2 text-left text-sm [overflow-wrap:anywhere] active:cursor-grabbing ${i.draft ? "border border-dashed border-lime-400/50 bg-lime-400/5" : "bg-zinc-800/80 hover:bg-zinc-800"}`}
                      >
                        <span className="flex items-center gap-1.5">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${kindInfo(i.kind).dot}`} />
                          <span className="font-medium leading-tight">{i.title}</span>
                        </span>
                        <span className="mt-0.5 line-clamp-3 block whitespace-pre-line text-xs text-zinc-400">{summary(i)}</span>
                        {i.draft && <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wider text-lime-400">Draft</span>}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-zinc-500">Drag a session to another day (on a phone, tap it and pick the day). Dashed ones are drafts: they go on the calendar when you press Publish.</p>

        </div>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">
            {block && <BlockGrid block={block} pending={pending} onRepeat={(w) => start(() => repeatWeekAction(block.id, w))} />}
            {!block && (
              <section className="card text-sm text-zinc-400">
                No block covers this week, so drafts come without numbers. Set one up on the <Link href="/strength" className="text-lime-400">Block tab</Link>.
              </section>
            )}
          </div>
          <Templates templates={props.templates} lifts={props.lifts} />
        </div>

      </div>

      {open && (
        <ItemSheet
          item={items.find((i) => keyOf(i) === keyOf(open)) ?? open}
          days={days}
          monday={monday}
          onClose={() => setOpen(null)}
          onMove={(d) => move(open, d)}
          onSaved={(title, notes) => setItems((list) => list.map((i) => (keyOf(i) === keyOf(open) ? { ...i, title, notes } : i)))}
          onDeleted={() => setItems((list) => list.filter((i) => keyOf(i) !== keyOf(open)))}
        />
      )}
    </div>
  );
}

/** What a card shows under its title: a run's main set (not its warm-up), a session's first lines. */
function summary(i: PlanItem) {
  const lines = i.notes.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (i.kind === "strength") return lines.slice(0, 1).join("");
  const main = i.kind === "run" ? lines.filter((l) => !/warm[\s-]*up|cool[\s-]*down|warm[\s-]*down|\bWU\b|\bWD\b|\bCD\b/i.test(l)) : lines;
  return (main.length ? main : lines).slice(0, 2).join("\n");
}

function Fig({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-white/5 px-2 py-2">
      <p className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</p>
      <p className="font-semibold tabular-nums">{value}</p>
      {sub ? <p className="text-[10px] text-zinc-500">{sub}</p> : null}
    </div>
  );
}

/** The block, every week side by side, with the week being planned picked out. */
function BlockGrid({ block, pending, onRepeat }: { block: Block; pending: boolean; onRepeat: (week: number) => void }) {
  const [sure, setSure] = useState(false);
  // If the table is wider than the screen, scroll it sideways just enough to show the week being planned.
  const here = useRef<HTMLTableCellElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const c = here.current;
    const b = box.current;
    if (!c || !b) return;
    const right = c.offsetLeft + c.offsetWidth;
    if (right > b.scrollLeft + b.clientWidth) b.scrollLeft = right - b.clientWidth + 8;
  }, [block.week]);
  return (
    <section className="card overflow-hidden">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {block.name} <span className="text-sm font-normal text-zinc-400">· planning week {block.week} of {block.weeks}</span>
        </h2>
        <div className="flex items-center gap-3 text-sm">
          {sure ? (
            <>
              <span className="text-zinc-400">Copy week {block.week} and push the rest back a week?</span>
              <button disabled={pending} onClick={() => { onRepeat(block.week); setSure(false); }} className="font-semibold text-lime-400">Yes</button>
              <button onClick={() => setSure(false)} className="text-zinc-400">No</button>
            </>
          ) : (
            <button onClick={() => setSure(true)} className="text-lime-400">Repeat week {block.week}</button>
          )}
          <Link href="/strength" className="text-zinc-400 hover:text-zinc-200">Edit on Block tab ›</Link>
        </div>
      </div>
      <div ref={box} className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-zinc-900 px-2 py-1.5 text-left text-xs font-medium text-zinc-500 shadow-[6px_0_6px_-6px_rgba(0,0,0,0.8)]">Lift</th>
              {Array.from({ length: block.weeks }, (_, i) => (
                <th key={i} className={`px-2 py-1.5 text-left text-xs font-medium ${i + 1 === block.week ? "rounded-t-lg bg-lime-400/10 text-lime-300" : "text-zinc-500"}`}>
                  W{i + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.lifts.map((l) => (
              <tr key={l.id}>
                <td className="sticky left-0 z-10 whitespace-nowrap border-t border-white/5 bg-zinc-900 px-2 py-2 font-medium shadow-[6px_0_6px_-6px_rgba(0,0,0,0.8)]">{l.name}</td>
                {Array.from({ length: block.weeks }, (_, i) => {
                  const c = l.cells[i] ?? { scheme: "", target: "" };
                  return (
                    <td
                      key={i}
                      ref={i + 1 === block.week ? here : undefined}
                      className={`whitespace-nowrap border-t border-white/5 px-2 py-2 align-top tabular-nums ${i + 1 === block.week ? "bg-lime-400/10 text-zinc-100" : "text-zinc-400"}`}
                    >
                      {c.scheme.trim() || c.target.trim() ? (
                        <>
                          <span className="block font-medium">{c.scheme.trim() || "–"}</span>
                          {c.target.trim() && <span className="block text-xs text-zinc-500">{c.target.trim()}{/kg$/i.test(c.target.trim()) ? "" : " kg"}</span>}
                        </>
                      ) : (
                        <span className="text-zinc-600">–</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Tap a session: move it to another day; a draft can also be edited or removed. */
function ItemSheet({
  item,
  days,
  monday,
  onClose,
  onMove,
  onSaved,
  onDeleted,
}: {
  item: PlanItem;
  days: Day[];
  monday: string;
  onClose: () => void;
  onMove: (day: string) => void;
  onSaved: (title: string, notes: string) => void;
  onDeleted: () => void;
}) {
  const [title, setTitle] = useState(item.title);
  const [notes, setNotes] = useState(item.notes);
  const [pending, start] = useTransition();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const back = `back=${encodeURIComponent(`/plan?week=${monday}`)}`;
  const href = item.kind === "strength" ? `/session/${item.id}?${back}` : ["run", "ride", "swim"].includes(item.kind) ? `/run/${item.id}?${back}` : `/schedule?view=day&date=${item.day}`;

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/60 lg:items-center lg:justify-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="mx-auto max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-white/10 bg-zinc-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:rounded-3xl lg:border">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{item.draft ? "Draft" : item.title}</h2>
          <button type="button" onClick={onClose} className="px-2 text-2xl text-zinc-500" aria-label="Close">×</button>
        </div>
        <label className="label">Day</label>
        <select value={item.day} onChange={(e) => onMove(e.target.value)} className="input mt-1 mb-3">
          {days.map((d) => (
            <option key={d.day} value={d.day}>{d.name} {d.date}</option>
          ))}
        </select>
        {item.draft ? (
          <>
            <label className="label">Title</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="input mt-1 mb-3" />
            <label className="label">Session</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={7} className="input mt-1 mb-3 font-mono text-sm" />
            <div className="flex gap-2">
              <button
                disabled={pending}
                onClick={() => start(async () => { await saveDraftAction(item.id, title, notes); onSaved(title, notes); onClose(); })}
                className="btn-primary flex-1 disabled:opacity-50"
              >
                Save
              </button>
              <button disabled={pending} onClick={() => start(async () => { await deleteDraftAction(item.id); onDeleted(); onClose(); })} className="btn-ghost text-rose-300 disabled:opacity-50">
                Remove
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mb-3 whitespace-pre-wrap text-sm text-zinc-300">{item.notes || "No details."}</p>
            <Link href={href} className="btn-ghost w-full">Open session</Link>
          </>
        )}
      </div>
    </div>
  );
}

/** The saved sessions the week's lifting is drafted from. */
function Templates({ templates, lifts }: { templates: Template[]; lifts: { id: string; name: string }[] }) {
  const [editing, setEditing] = useState<TemplateInput | null>(null);
  return (
    <section className="card">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="label">Your sessions</h2>
        <button onClick={() => setEditing({ title: "", kind: "strength", weekday: 0, liftId: null, mainName: "", accessories: "" })} className="text-sm text-lime-400">+ Add</button>
      </div>
      <p className="mb-2 text-xs text-zinc-500">Each week&apos;s lifting is drafted from these: the main lift gets that week&apos;s numbers from the Block tab, the rest stays the same.</p>
      {templates.length === 0 && <p className="text-sm text-zinc-400">None yet.</p>}
      <ul className="divide-y divide-white/5">
        {templates.map((t) => (
          <li key={t.id}>
            <button onClick={() => setEditing({ id: t.id, title: t.title, kind: t.kind, weekday: t.weekday, liftId: t.liftId, mainName: t.mainName, accessories: t.accessories })} className="flex w-full items-center justify-between gap-2 py-2 text-left hover:opacity-80">
              <span className="min-w-0">
                <span className="block truncate font-medium">{t.title}</span>
                <span className="block truncate text-xs text-zinc-400">
                  {WEEKDAYS[t.weekday]}
                  {t.liftId ? ` · ${lifts.find((l) => l.id === t.liftId)?.name ?? "lift"} from the Block` : ""}
                </span>
              </span>
              <span className="text-zinc-500">›</span>
            </button>
          </li>
        ))}
      </ul>
      {editing && <TemplateSheet t={editing} lifts={lifts} onClose={() => setEditing(null)} />}
    </section>
  );
}

function TemplateSheet({ t, lifts, onClose }: { t: TemplateInput; lifts: { id: string; name: string }[]; onClose: () => void }) {
  const [v, setV] = useState(t);
  const [pending, start] = useTransition();
  const set = (k: keyof TemplateInput, val: unknown) => setV((x) => ({ ...x, [k]: val }));
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/60 lg:items-center lg:justify-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="mx-auto max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-white/10 bg-zinc-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:rounded-3xl lg:border">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t.id ? "Edit session" : "New session"}</h2>
          <button type="button" onClick={onClose} className="px-2 text-2xl text-zinc-500" aria-label="Close">×</button>
        </div>
        <label className="label">Name</label>
        <input value={v.title} onChange={(e) => set("title", e.target.value)} placeholder="Lower Push" className="input mt-1 mb-3" />
        <label className="label">Usual day</label>
        <select value={v.weekday} onChange={(e) => set("weekday", Number(e.target.value))} className="input mt-1 mb-3">
          {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
        </select>
        <label className="label">Main lift from the Block tab</label>
        <select value={v.liftId ?? ""} onChange={(e) => set("liftId", e.target.value || null)} className="input mt-1 mb-3">
          <option value="">None</option>
          {lifts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        {v.liftId && (
          <>
            <label className="label">Written as</label>
            <input value={v.mainName} onChange={(e) => set("mainName", e.target.value)} placeholder="Back squat" className="input mt-1 mb-1" />
            <p className="mb-3 text-xs text-zinc-500">The first line becomes e.g. &quot;{v.mainName || "Back squat"} 2 x 10 @ 80 kg&quot;, with that week&apos;s numbers.</p>
          </>
        )}
        <label className="label">The rest (one exercise per line)</label>
        <textarea value={v.accessories} onChange={(e) => set("accessories", e.target.value)} rows={6} placeholder={"Bulgarian split squat 3 x 6-10\nLeg extension 3 x 10-15"} className="input mt-1 mb-3 font-mono text-sm" />
        <div className="flex gap-2">
          <button disabled={pending || !v.title.trim()} onClick={() => start(async () => { await saveTemplateAction(v); onClose(); })} className="btn-primary flex-1 disabled:opacity-50">Save</button>
          {t.id && (
            <button disabled={pending} onClick={() => start(async () => { await deleteTemplateAction(t.id!); onClose(); })} className="btn-ghost text-rose-300 disabled:opacity-50">Delete</button>
          )}
        </div>
      </div>
    </div>
  );
}
