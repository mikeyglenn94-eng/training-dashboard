"use client";

import Link from "@/components/AppLink";
import ViewSwitch from "@/components/ViewSwitch";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Status } from "@/lib/data";
import { deletePlanned, deletePlannedMany, movePlanned, pastePlanned, savePlanned, toggleWeekdayPlace } from "@/app/actions";
import { DAY_PLACES, type DayPlace } from "@/lib/session-place";
import { summary } from "@/lib/planner-core";
import { addLiftingAction } from "@/app/plan/actions";
import { KINDS, kindInfo, type Kind } from "@/lib/sports";

export type View = "day" | "week" | "month";
export type CalPlanned = { id: number; day: string; kind: Kind; title: string; notes: string; pct: number; status: Status };
export type CalActivity = { id: string; day: string; kind: Kind; name: string; detail: string };

type Clip = { ids: number[]; label: string; first: string; multiDay: boolean };
type Editing = { id?: number; day: string; kind: Kind; title: string; notes: string };
type Drag = { id: number; title: string; kind: Kind; from: string; x: number; y: number };
export type Press = (p: CalPlanned, e: React.TouchEvent | React.MouseEvent) => void;

function dayAt(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y)?.closest("[data-day]") as HTMLElement | null;
  return el?.dataset.day ?? null;
}

const CLIP_KEY = "td_clipboard";
const FILTER_KEY = "td_filter";
type Filter = "all" | "run" | "lift";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "run", label: "Running" },
  { id: "lift", label: "Lifting" },
];

/** Big screen: the week is side by side, and clicking a day opens it underneath. */
const isWide = () => window.matchMedia("(min-width: 64rem)").matches;

function fmt(day: string, opts: Intl.DateTimeFormatOptions) {
  const [y, m, d] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

export default function Calendar(props: {
  view: View;
  date: string;
  days: string[];
  week: string[];
  month: string | null;
  today: string;
  prev: string;
  next: string;
  planned: CalPlanned[];
  acts: CalActivity[];
  places: Record<string, DayPlace[]>;
}) {
  const { view, date, days, week, month, today, prev, next } = props;
  const [filter, setFilter] = useState<Filter>("all");
  const match = (k: Kind) => filter === "all" || (filter === "run" ? k === "run" : k === "strength");
  // Sessions just dragged to a new day show there straight away.
  const [moved, setMoved] = useState<Record<number, string>>({});
  const planned = props.planned
    .map((p) => (moved[p.id] ? { ...p, day: moved[p.id] } : p))
    .filter((p) => match(p.kind));
  const acts = props.acts.filter((a) => match(a.kind));
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [clip, setClip] = useState<Clip | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [toast, setToast] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const suppressClick = useRef(false);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const opened = view === "week" && !selecting && openDay && days.includes(openDay) ? openDay : null;

  /**
   * Drag and drop. On a phone: press and hold a session, then drag it onto a day.
   * With a mouse: click and drag. Days are any element with data-day.
   */
  const press: Press = (p, e) => {
    if (selecting || e.defaultPrevented) return;
    const touch = "touches" in e;
    const pt = touch ? e.touches[0] : e;
    if (!touch && (e as React.MouseEvent).button !== 0) return;
    const sx = pt.clientX;
    const sy = pt.clientY;
    let active = false;
    let cur: Drag | null = null;
    let timer: number | undefined;
    let scroller: number | undefined;

    const begin = (x: number, y: number) => {
      active = true;
      cur = { id: p.id, title: p.title, kind: p.kind, from: p.day, x, y };
      setDrag(cur);
      setOver(p.day);
      navigator.vibrate?.(15);
    };
    const move = (x: number, y: number, ev: Event) => {
      if (!active) {
        if (Math.hypot(x - sx, y - sy) > 8) {
          if (touch) cleanup();
          else begin(x, y);
        }
        return;
      }
      ev.preventDefault();
      cur = { ...cur!, x, y };
      setDrag(cur);
      setOver(dayAt(x, y));
      clearInterval(scroller);
      const edge = y < 90 ? -14 : y > window.innerHeight - 150 ? 14 : 0;
      if (edge) scroller = window.setInterval(() => window.scrollBy(0, edge), 16);
    };
    const tm = (ev: TouchEvent) => move(ev.touches[0].clientX, ev.touches[0].clientY, ev);
    const mm = (ev: MouseEvent) => move(ev.clientX, ev.clientY, ev);
    const end = () => {
      const wasActive = active;
      const d = cur;
      cleanup();
      if (!wasActive || !d) return;
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 400);
      const target = dayAt(d.x, d.y);
      if (target && target !== d.from) {
        setMoved((m) => ({ ...m, [d.id]: target }));
        start(async () => {
          await movePlanned(d.id, target);
          setToast(`Moved ${d.title} to ${fmt(target, { weekday: "short", day: "numeric", month: "short" })}.`);
        });
      }
    };
    function cleanup() {
      clearTimeout(timer);
      clearInterval(scroller);
      document.removeEventListener("touchmove", tm);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", end);
      document.removeEventListener("mousemove", mm);
      document.removeEventListener("mouseup", end);
      active = false;
      setDrag(null);
      setOver(null);
    }
    if (touch) {
      timer = window.setTimeout(() => begin(sx, sy), 320);
      document.addEventListener("touchmove", tm, { passive: false });
      document.addEventListener("touchend", end);
      document.addEventListener("touchcancel", end);
    } else {
      document.addEventListener("mousemove", mm);
      document.addEventListener("mouseup", end);
    }
  };
  const tapGuard = (fn: () => void) => () => {
    if (suppressClick.current) return;
    fn();
  };

  // The clipboard survives moving between weeks and months.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CLIP_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setClip(JSON.parse(raw));
      const f = localStorage.getItem(FILTER_KEY);
      if (f === "run" || f === "lift") setFilter(f);
    } catch {}
  }, []);

  // Week view: open at today's card instead of Monday's.
  const startDay = days[0];
  useEffect(() => {
    if (view !== "week" || !days.includes(today) || today === startDay) return;
    // On a big screen the whole week is side by side, so there's nothing to scroll to.
    if (isWide()) return;
    document.querySelector(`[data-day="${today}"]`)?.scrollIntoView({ block: "start" });
    // Only when the week shown changes, not on every refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, startDay, today]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const saveClip = (c: Clip | null) => {
    setClip(c);
    try {
      if (c) localStorage.setItem(CLIP_KEY, JSON.stringify(c));
      else localStorage.removeItem(CLIP_KEY);
    } catch {}
  };

  const byDay = (d: string) => planned.filter((p) => p.day === d);
  const toggle = (ids: number[]) =>
    setSelected((s) => {
      const n = new Set(s);
      const allOn = ids.every((id) => n.has(id));
      ids.forEach((id) => (allOn ? n.delete(id) : n.add(id)));
      return n;
    });

  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };

  const copy = () => {
    const ids = [...selected];
    if (!ids.length) return;
    const chosen = planned.filter((p) => selected.has(p.id)).map((p) => p.day).sort();
    saveClip({
      ids,
      label: `${ids.length} session${ids.length > 1 ? "s" : ""}`,
      first: chosen[0],
      multiDay: new Set(chosen).size > 1,
    });
    stopSelecting();
    setToast("Copied. Tap Paste on any day.");
  };

  const removeSelected = () => {
    const ids = [...selected];
    if (!ids.length || !confirm(`Delete ${ids.length} session${ids.length > 1 ? "s" : ""}?`)) return;
    start(async () => {
      await deletePlannedMany(ids);
      stopSelecting();
      setToast("Deleted.");
    });
  };

  const paste = (day: string, alignWeek = false) => {
    if (!clip) return;
    start(async () => {
      const n = await pastePlanned(clip.ids, day, alignWeek);
      setToast(
        n
          ? alignWeek
            ? `Pasted ${n} session${n > 1 ? "s" : ""} into this week.`
            : `Pasted ${n} session${n > 1 ? "s" : ""} starting ${fmt(day, { weekday: "short", day: "numeric", month: "short" })}.`
          : "Nothing to paste. The copied sessions were deleted.",
      );
    });
  };

  // Home / Third Space: one choice per weekday, for every week until it's changed.
  const [dayPlaces, showPlaces] = useOptimistic(props.places);
  const pickPlace = (d: string, place: DayPlace) =>
    start(async () => {
      const on = dayPlaces[d] ?? [];
      showPlaces({ ...dayPlaces, [d]: on.includes(place) ? on.filter((x) => x !== place) : [place] });
      try {
        await toggleWeekdayPlace(d, place);
        setToast(on.includes(place) ? `${fmt(d, { weekday: "long" })}s cleared.` : `Every ${fmt(d, { weekday: "long" })} is now ${DAY_PLACES.find((x) => x.id === place)!.label}.`);
      } catch {
        setToast("Couldn't save that. Try again.");
      }
    });

  // "Add lifting from the Block": what it did, with an undo.
  const [filled, setFilled] = useState<{ week: string; text: string; ids: number[] } | null>(null);
  const addLifting = () =>
    start(async () => {
      try {
        const r = await addLiftingAction(days[0]);
        if (!r) return;
        const n = r.ids.length;
        const text = [
          n ? `Added ${n} lifting ${n === 1 ? "session" : "sessions"}${r.block ? ` from ${r.block}` : ". No block covers this week, so there are no weights"}.` : "Nothing added.",
          r.already.length ? `Already there: ${r.already.join(", ")}.` : "",
          r.past.length ? `Day already gone: ${r.past.join(", ")}.` : "",
          !n && !r.already.length && !r.past.length ? "Add your usual sessions at the bottom of the Block tab first." : "",
        ].filter(Boolean).join(" ");
        setFilled({ week: days[0], text, ids: r.ids });
      } catch {
        setToast("Couldn't add them. Try again.");
      }
    });
  const undoLifting = (ids: number[]) =>
    start(async () => {
      await deletePlannedMany(ids);
      setFilled(null);
      setToast("Removed.");
    });

  const href = (v: View, d: string) => `/schedule?view=${v}&date=${d}`;
  /** Open a session: the logger, the run page, or the edit panel. */
  const openSession = (p: CalPlanned, backDay = date) =>
    p.kind === "strength"
      ? router.push(`/session/${p.id}?back=${encodeURIComponent(href(view, backDay))}`)
      : p.kind === "run" || p.kind === "ride" || p.kind === "swim"
        ? router.push(`/run/${p.id}?back=${encodeURIComponent(href(view, backDay))}`)
        : setEditing({ id: p.id, day: p.day, kind: p.kind, title: p.title, notes: p.notes });
  const shown = planned.filter((p) => days.includes(p.day) && (!month || p.day.startsWith(month)));

  return (
    <div className={selecting || clip ? "pb-16" : ""}>
      <ViewSwitch view={view} date={date} today={today} prev={prev} next={next} />

      <div className="mb-3 flex items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => {
              setFilter(f.id);
              setSelected(new Set());
              try { localStorage.setItem(FILTER_KEY, f.id); } catch {}
            }}
            className={`rounded-full border px-3 py-1 text-sm font-medium ${filter === f.id ? "border-lime-400 bg-lime-400 text-zinc-950" : "border-white/10 text-zinc-300"}`}
          >
            {f.label}
          </button>
        ))}
        {!selecting && (
          <button onClick={() => setSelecting(true)} className="ml-auto text-sm font-medium text-lime-400">
            Select
          </button>
        )}
      </div>

      {view === "week" && !selecting && days[6] >= today && filter !== "run" && (
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="button" disabled={pending} onClick={addLifting} className="btn-ghost px-3 py-2 text-sm disabled:opacity-50">
            + Add lifting from the Block
          </button>
          {filled?.week === days[0] && (
            <p className="text-sm text-zinc-300">
              {filled.text}{" "}
              {filled.ids.length > 0 && (
                <button type="button" disabled={pending} onClick={() => undoLifting(filled.ids)} className="font-medium text-lime-400">
                  Undo
                </button>
              )}
            </p>
          )}
        </div>
      )}

      {view === "week" && clip?.multiDay && !selecting && (
        <button disabled={pending} onClick={() => paste(days[0], true)} className="btn-primary mb-3 w-full">
          Paste week here (same weekdays)
        </button>
      )}

      {view === "day" && (
        <div className="mb-3 grid grid-cols-7 gap-1">
          {week.map((d) => {
            const n = props.planned.filter((p) => (moved[p.id] ?? p.day) === d && match(p.kind)).length;
            return (
              <Link
                key={d}
                href={href("day", d)}
                data-day={d}
                onClick={(e) => { if (suppressClick.current) e.preventDefault(); }}
                className={`flex flex-col items-center rounded-xl border py-2 ${over === d ? "border-lime-400 bg-lime-400/15" : d === date ? "border-lime-400/60 bg-zinc-800" : "border-white/5 bg-zinc-900/70"}`}
              >
                <span className="text-[10px] font-medium uppercase text-zinc-500">{fmt(d, { weekday: "short" }).slice(0, 2)}</span>
                <span className={`text-base font-semibold ${d === today ? "text-lime-400" : "text-zinc-200"}`}>{Number(d.slice(8))}</span>
                <span className="mt-0.5 flex h-1.5 gap-0.5">
                  {Array.from({ length: Math.min(n, 3) }, (_, i) => <span key={i} className="h-1.5 w-1.5 rounded-full bg-zinc-400" />)}
                </span>
              </Link>
            );
          })}
        </div>
      )}

      {view === "month" ? (
        <MonthGrid
          days={days}
          month={month!}
          today={today}
          planned={planned}
          selecting={selecting}
          selected={selected}
          pasting={!!clip && !selecting}
          onDay={(d) => (selecting ? toggle(byDay(d).map((p) => p.id)) : clip ? paste(d) : null)}
          dayHref={(d) => href("day", d)}
          press={press}
          over={over}
          suppress={suppressClick}
        />
      ) : (
        <div className={view === "week" ? "grid gap-2 lg:grid-cols-7" : "space-y-2"}>
          {days.map((d) => {
            const items = byDay(d);
            const extra = acts.filter((a) => a.day === d);
            const at = view === "week" ? (dayPlaces[d] ?? []) : [];
            const allOn = items.length > 0 && items.every((p) => selected.has(p.id));
            return (
              <section
                key={d}
                data-day={d}
                onClick={(e) => {
                  // Anywhere on the day that isn't a button of its own.
                  if (view !== "week" || selecting || suppressClick.current || !isWide() || (e.target as HTMLElement).closest("button, a")) return;
                  setOpenDay(opened === d ? null : d);
                }}
                className={`card min-w-0 scroll-mt-3 py-3 transition ${view === "week" ? "lg:min-h-48 lg:cursor-pointer lg:px-2" : ""} ${over === d && drag ? "border-lime-400 bg-lime-400/10" : `${DAY_PLACES.find((x) => x.id === at[0])?.day ?? ""} ${opened === d ? "lg:border-zinc-300" : d === today ? "border-lime-400/60" : ""}`}`}
              >
                <div className="flex items-center justify-between gap-2">
                  {view === "week" ? (
                    <Link
                      href={href("day", d)}
                      onClick={(e) => {
                        if (selecting || !isWide()) return;
                        e.preventDefault();
                        setOpenDay(opened === d ? null : d);
                      }}
                      className={`text-sm font-semibold ${d === today ? "text-lime-400" : "text-zinc-300"}`}>
                      <span className="lg:hidden">{fmt(d, { weekday: "long", day: "numeric", month: "short" })}</span>
                      <span className="hidden pl-1 lg:block">
                        {fmt(d, { weekday: "short" })} <span className="block text-xs font-normal text-zinc-500">{fmt(d, { day: "numeric", month: "short" })}</span>
                      </span>
                    </Link>
                  ) : (
                    <span className="label">Sessions</span>
                  )}
                  <div className="flex items-center gap-1">
                    {selecting && items.length > 0 && (
                      <button onClick={() => toggle(items.map((p) => p.id))} className="rounded-lg px-2 py-1 text-xs font-medium text-lime-400">
                        {allOn ? "Unselect day" : "Select day"}
                      </button>
                    )}
                    {!selecting && clip && (
                      <button disabled={pending} onClick={() => paste(d)} className="rounded-lg bg-lime-400/15 px-2.5 py-1 text-xs font-semibold text-lime-400">
                        Paste
                      </button>
                    )}
                    {!selecting && (
                      <button
                        onClick={() => setEditing({ day: d, kind: filter === "lift" ? "strength" : "run", title: "", notes: "" })}
                        className="h-7 w-7 rounded-lg text-lg leading-none text-zinc-400 active:bg-white/5"
                        aria-label="Add session"
                      >
                        +
                      </button>
                    )}
                  </div>
                </div>
                {view === "week" && !selecting && (
                  <div className="mt-1.5 flex flex-wrap gap-1 lg:px-1">
                    {DAY_PLACES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        aria-pressed={at.includes(s.id)}
                        disabled={pending}
                        onClick={() => pickPlace(d, s.id)}
                        className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium lg:px-1.5 lg:py-0.5 lg:text-[10px] ${at.includes(s.id) ? s.on : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-zinc-200"}`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                )}
                {items.length === 0 && extra.length === 0 && <p className={`mt-1 text-sm text-zinc-500 ${view === "week" ? "lg:px-1" : ""}`}>{filter === "all" ? "Rest" : filter === "run" ? "No running" : "No lifting"}</p>}
                <ul className="mt-1 space-y-1.5">
                  {items.map((p) => (
                    <SessionCard
                      key={p.id}
                      p={p}
                      past={d < today}
                      full={view === "day"}
                      selecting={selecting}
                      selected={selected.has(p.id)}
                      dragging={drag?.id === p.id}
                      onPress={(e) => press(p, e)}
                      onTap={tapGuard(() =>
                        selecting ? toggle([p.id]) : view === "week" && isWide() ? setOpenDay(d) : openSession(p),
                      )}
                    />
                  ))}
                  {extra.map((a) => (
                    <li key={a.id} className="flex items-center gap-3 px-1 pt-1 text-sm text-zinc-400">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${kindInfo(a.kind).dot}`} />
                      <span className="truncate">{a.name}{a.detail ? ` · ${a.detail}` : ""}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {opened && (
        <section className="card mt-3 hidden lg:block">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-semibold">{fmt(opened, { weekday: "long", day: "numeric", month: "long" })}</h2>
            <button type="button" onClick={() => setOpenDay(null)} className="px-2 text-2xl text-zinc-500" aria-label="Close day">×</button>
          </div>
          {byDay(opened).length === 0 && <p className="text-sm text-zinc-500">Nothing planned.</p>}
          <ul className="grid grid-cols-2 gap-3 xl:grid-cols-3">
            {byDay(opened).map((p) => (
              <SessionCard key={p.id} p={p} past={opened < today} full selecting={false} selected={false} dragging={false} onPress={() => {}} onTap={() => openSession(p, opened)} />
            ))}
          </ul>
        </section>
      )}

      {/* Bottom bar for selecting or pasting */}
      {(selecting || clip) && (
        <div className="fixed inset-x-0 z-30 px-3" style={{ bottom: "calc(68px + env(safe-area-inset-bottom))" }}>
          <div className="mx-auto flex max-w-lg items-center gap-2 rounded-2xl border border-white/10 bg-zinc-800/95 p-2 shadow-xl backdrop-blur">
            {selecting ? (
              <>
                <span className="pl-2 text-sm text-zinc-300">{selected.size} selected</span>
                <button onClick={() => setSelected(new Set(shown.map((p) => p.id)))} className="rounded-lg px-2 py-2 text-xs text-zinc-300">
                  All
                </button>
                <div className="ml-auto flex gap-1.5">
                  <button onClick={removeSelected} disabled={!selected.size || pending} className="rounded-xl px-3 py-2 text-sm text-rose-400 disabled:opacity-40">
                    Delete
                  </button>
                  <button onClick={copy} disabled={!selected.size} className="rounded-xl bg-lime-400 px-4 py-2 text-sm font-semibold text-zinc-950 disabled:opacity-40">
                    Copy
                  </button>
                  <button onClick={stopSelecting} className="rounded-xl px-3 py-2 text-sm text-zinc-300">Done</button>
                </div>
              </>
            ) : (
              <>
                <span className="pl-2 text-sm text-zinc-300">
                  {pending ? (
                    "Pasting…"
                  ) : (
                    <>
                      <b className="text-white">{clip!.label}</b> copied
                      {clip!.multiDay && clip!.first ? ` from ${fmt(clip!.first, { weekday: "short", day: "numeric", month: "short" })} on` : ""}.
                      {" "}Paste puts the first day on the day you tap.
                    </>
                  )}
                </span>
                <button onClick={() => saveClip(null)} className="ml-auto rounded-xl px-3 py-2 text-sm text-zinc-300">Clear</button>
              </>
            )}
          </div>
        </div>
      )}

      {!selecting && !clip && planned.length > 0 && (
        <p className="mt-3 text-center text-xs text-zinc-500">
          <span className={view === "week" ? "lg:hidden" : ""}>Press and hold a session to drag it to another day.</span>
          {view === "week" && <span className="hidden lg:inline">Click a day to see its sessions in full. Drag a session to move it. Home or Third Space sets that weekday for every week.</span>}
        </p>
      )}

      {drag && (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-xl border border-lime-400 bg-zinc-800 px-3 py-2 text-sm font-semibold shadow-2xl"
          style={{ left: drag.x, top: drag.y - 28 }}
        >
          <span className={`mr-1.5 text-[10px] uppercase ${kindInfo(drag.kind).color}`}>{kindInfo(drag.kind).label}</span>
          {drag.title}
          {over && over !== drag.from && (
            <span className="block text-xs font-normal text-lime-400">to {fmt(over, { weekday: "short", day: "numeric" })}</span>
          )}
        </div>
      )}

      {toast && (
        <div className="fixed inset-x-0 top-4 z-50 flex justify-center px-4">
          <div className="rounded-xl bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 shadow-lg">{toast}</div>
        </div>
      )}

      {editing && <Editor e={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function SessionCard(props: {
  p: CalPlanned;
  past: boolean;
  full: boolean;
  selecting: boolean;
  selected: boolean;
  dragging: boolean;
  onPress: (e: React.TouchEvent | React.MouseEvent) => void;
  onTap: () => void;
}) {
  const { p, past, full, selecting, selected, dragging, onPress, onTap } = props;
  const k = kindInfo(p.kind);
  const lines = p.notes.split("\n").map((l) => l.trim()).filter(Boolean);
  const showLines = full ? lines : lines.slice(0, 3);
  const short = full ? "" : summary(p).split("\n")[0];
  return (
    <li className={`rounded-xl ${selected || full ? "" : "lg:bg-white/5"}`}>
      <button
        onClick={onTap}
        onTouchStart={onPress}
        onMouseDown={onPress}
        onContextMenu={(e) => e.preventDefault()}
        style={{ WebkitTouchCallout: "none" }}
        className={`flex w-full select-none items-start gap-3 rounded-xl px-2 py-2 text-left transition ${full ? "" : "lg:flex-col lg:gap-1 xl:flex-row xl:gap-2"} ${dragging ? "opacity-30" : ""} ${selected ? "bg-lime-400/15 ring-1 ring-lime-400/60" : "active:bg-white/5"}`}
      >
        {selecting ? (
          <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[11px] ${selected ? "border-lime-400 bg-lime-400 text-zinc-950" : "border-zinc-500"}`}>
            {selected ? "✓" : ""}
          </span>
        ) : (
          <StatusMark status={p.status} pct={p.pct} past={past} />
        )}
        <span className={`min-w-0 flex-1 ${full ? "" : "lg:w-full"}`}>
          <span className={`block text-[11px] font-semibold uppercase tracking-wide ${k.color}`}>
            {k.label}
          </span>
          <span className={`block font-medium leading-snug [overflow-wrap:anywhere] ${full ? "" : "lg:text-sm"}`}>{p.title}</span>
          {showLines.map((l, i) => (
            <span key={i} className={`block text-sm text-zinc-400 ${full ? "truncate lg:whitespace-normal" : "truncate lg:hidden"}`}>{l}</span>
          ))}
          {short && <span className="hidden truncate text-xs text-zinc-400 lg:block">{short}</span>}
          {!full && lines.length > 3 && <span className="block text-xs text-zinc-500 lg:hidden">+{lines.length - 3} more</span>}
        </span>
      </button>
    </li>
  );
}

function MonthGrid(props: {
  days: string[];
  month: string;
  today: string;
  planned: CalPlanned[];
  selecting: boolean;
  selected: Set<number>;
  pasting: boolean;
  onDay: (d: string) => void;
  dayHref: (d: string) => string;
  press: Press;
  over: string | null;
  suppress: React.RefObject<boolean>;
}) {
  const { days, month, today, planned, selecting, selected, pasting, onDay, dayHref, press, over, suppress } = props;
  return (
    <div>
      <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-medium text-zinc-500">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((d) => {
          const items = planned.filter((p) => p.day === d);
          const inMonth = d.startsWith(month);
          const anySel = items.some((p) => selected.has(p.id));
          const body = (
            <>
              <span className={`text-xs font-semibold ${d === today ? "text-lime-400" : inMonth ? "text-zinc-300" : "text-zinc-600"}`}>
                {Number(d.slice(8))}
              </span>
              <span className="mt-1 flex flex-col gap-0.5">
                {items.slice(0, 3).map((p) => (
                  <span
                    key={p.id}
                    onTouchStart={(e) => press(p, e)}
                    onMouseDown={(e) => { if (!selecting && !pasting) { e.preventDefault(); press(p, e); } }}
                    onContextMenu={(e) => e.preventDefault()}
                    style={{ WebkitTouchCallout: "none" }}
                    className={`select-none truncate rounded px-1 py-0.5 text-[9px] font-medium leading-tight ${selected.has(p.id) ? "bg-lime-400 text-zinc-950" : "bg-white/5 " + kindInfo(p.kind).color}`}
                  >
                    {(p.status !== "none" || d < today) && (
                      <span className={`mr-0.5 inline-block h-1.5 w-1.5 rounded-full align-middle ${statusDot(p.status)}`} />
                    )}
                    {p.title}
                  </span>
                ))}
                {items.length > 3 && <span className="text-[9px] text-zinc-500">+{items.length - 3}</span>}
              </span>
            </>
          );
          const cls = `flex min-h-[78px] flex-col rounded-lg border p-1 text-left ${over === d ? "border-lime-400 bg-lime-400/15" : anySel ? "border-lime-400/70" : d === today ? "border-lime-400/40" : "border-white/5"} ${inMonth ? "bg-zinc-900/70" : "bg-zinc-900/30"}`;
          return selecting || pasting ? (
            <button key={d} data-day={d} onClick={() => onDay(d)} className={`${cls} ${pasting ? "border-dashed border-lime-400/40" : ""}`}>
              {body}
            </button>
          ) : (
            <Link key={d} data-day={d} href={dayHref(d)} onClick={(e) => { if (suppress.current) e.preventDefault(); }} className={cls}>
              {body}
            </Link>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs text-zinc-500">
        {selecting ? "Tap days to select all their sessions." : pasting ? "Tap a day to paste there." : "Tap a day to open it."}
      </p>
    </div>
  );
}

export function Editor({ e, onClose, back }: { e: Editing; onClose: () => void; back?: string }) {
  const [pending, start] = useTransition();
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/60" onClick={onClose}>
      <form
        onClick={(ev) => ev.stopPropagation()}
        action={(fd) => start(async () => { await savePlanned(fd); onClose(); })}
        className="mx-auto w-full max-w-lg space-y-3 rounded-t-3xl border-t border-white/10 bg-zinc-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{e.id ? "Edit session" : "New session"}</h2>
          <button type="button" onClick={onClose} className="px-2 text-2xl text-zinc-500" aria-label="Close">×</button>
        </div>
        {e.id && <input type="hidden" name="id" value={e.id} />}
        <div className="grid grid-cols-2 gap-3">
          <input type="date" name="day" defaultValue={e.day} className="input" required />
          <select name="kind" defaultValue={e.kind} className="input">
            {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </div>
        <input name="title" defaultValue={e.title} placeholder="Title, e.g. Norwegian 4x4" className="input" maxLength={200} />
        <textarea
          name="notes"
          defaultValue={e.notes}
          rows={6}
          placeholder={"Details, one per line\ne.g. 10 min warm up\n4 x 4 min threshold, 3 min easy"}
          className="input"
          maxLength={4000}
        />
        <button disabled={pending} className="btn-primary w-full disabled:opacity-60">{pending ? "Saving…" : "Save"}</button>
        {e.id && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (!confirm("Delete this session?")) return;
              const fd = new FormData();
              fd.set("id", String(e.id));
              if (back) fd.set("back", back);
              start(async () => { await deletePlanned(fd); if (!back) onClose(); });
            }}
            className="w-full py-2 text-sm text-rose-400"
          >
            Delete session
          </button>
        )}
      </form>
    </div>
  );
}

const statusDot = (s: Status) => (s === "full" ? "bg-lime-400" : s === "partial" ? "bg-amber-400" : "bg-rose-500");

/** Green tick = 80%+ done, orange = some done (shows %), red cross = day passed with nothing done. */
function StatusMark({ status, pct, past }: { status: Status; pct: number; past: boolean }) {
  const base = "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold";
  if (status === "full") return <span className={`${base} border-lime-400 bg-lime-400 text-zinc-950`} title="Done">✓</span>;
  if (status === "partial")
    return (
      <span className={`${base} border-amber-400 bg-amber-400 text-[8px] text-zinc-950`} title={`${Math.round(pct * 100)}% done`}>
        {Math.round(pct * 100)}
      </span>
    );
  if (past) return <span className={`${base} border-rose-500 text-rose-400`} title="Missed">✕</span>;
  return <span className={`${base} border-zinc-600`} />;
}
