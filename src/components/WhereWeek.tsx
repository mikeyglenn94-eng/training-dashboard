"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveWhereAction } from "@/app/actions";
import type { DayPlan, ShownDay, Slot, When } from "@/lib/where";

const WHEN_LABEL: Record<When, string> = { morning: "Morning", lunch: "Lunch", evening: "Evening", any: "Any time" };
const WHEN_ORDER: When[] = ["morning", "lunch", "evening", "any"];

const dayName = (d: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
const classList = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

/** The "Where" view: one line per day of the week, tap a day to change it. */
export default function WhereWeek({ days, today, places, sessions }: { days: ShownDay[]; today: string; places: string[]; sessions: Record<string, string[]> }) {
  const [open, setOpen] = useState<ShownDay | null>(null);
  return (
    <>
      <p className="mb-3 text-sm text-zinc-400">Where you&apos;ll be and any classes. Tap a day to change it, or save it as your usual for that weekday.</p>
      <ul className="space-y-2">
        {days.map((d) => (
          <li key={d.day}>
            <button type="button" onClick={() => setOpen(d)} className={`card w-full text-left active:bg-zinc-800/70 ${d.day === today ? "border-lime-400/40" : ""}`}>
              <div className="flex items-baseline justify-between gap-3">
                <span className={`font-semibold ${d.day === today ? "text-lime-400" : ""}`}>{dayName(d.day, { weekday: "long", day: "numeric", month: "short" })}</span>
                {d.plan && d.usual && <span className="text-[11px] uppercase tracking-wider text-zinc-500">Usual</span>}
              </div>
              <DaySummary plan={d.plan} />
              {(sessions[d.day] ?? []).length > 0 && (
                <p className="mt-1.5 truncate text-xs text-zinc-500">Planned: {sessions[d.day].join(" · ")}</p>
              )}
            </button>
          </li>
        ))}
      </ul>
      {open && <Editor key={open.day} shown={open} places={places} onClose={() => setOpen(null)} />}
    </>
  );
}

function DaySummary({ plan }: { plan: DayPlan | null }) {
  if (!plan) return <p className="mt-1 text-sm text-zinc-500">Nothing set</p>;
  if (plan.rest) return <p className="mt-1 text-sm font-medium text-sky-300">Rest day{plan.note ? <span className="font-normal text-zinc-400"> · {plan.note}</span> : null}</p>;
  const slots = [...plan.slots].sort((a, b) => WHEN_ORDER.indexOf(a.when) - WHEN_ORDER.indexOf(b.when));
  return (
    <div className="mt-1 space-y-1.5">
      {slots.map((s, i) => (
        <div key={i}>
          <p className="text-sm">
            {s.when !== "any" && <span className="text-zinc-400">{WHEN_LABEL[s.when]} · </span>}
            <span className="font-medium">{s.place || "Somewhere"}</span>
          </p>
          {classList(s.classes).length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1.5">
              {classList(s.classes).map((c) => (
                <span key={c} className="rounded-full bg-lime-400/10 px-2 py-0.5 text-xs text-lime-300">{c}</span>
              ))}
            </div>
          )}
        </div>
      ))}
      {plan.note && <p className="text-sm text-zinc-400">{plan.note}</p>}
    </div>
  );
}

function Editor({ shown, places, onClose }: { shown: ShownDay; places: string[]; onClose: () => void }) {
  const router = useRouter();
  const start = shown.plan ?? { rest: false, slots: [], note: "" };
  const [rest, setRest] = useState(start.rest);
  const [slots, setSlots] = useState<Slot[]>(start.slots.length ? start.slots : [{ when: "morning", place: "", classes: "" }]);
  const [note, setNote] = useState(start.note);
  const [pending, run] = useTransition();
  const [error, setError] = useState(false);

  const set = (i: number, patch: Partial<Slot>) => setSlots((xs) => xs.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  const save = (scope: "day" | "usual" | "reset") =>
    run(async () => {
      try {
        await saveWhereAction(shown.day, { rest, slots, note }, scope);
        router.refresh();
        onClose();
      } catch {
        setError(true);
      }
    });
  const weekday = dayName(shown.day, { weekday: "long" });

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/60 lg:items-center lg:justify-center" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="mx-auto max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-white/10 bg-zinc-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:rounded-3xl lg:border"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{dayName(shown.day, { weekday: "long", day: "numeric", month: "short" })}</h2>
          <button type="button" onClick={onClose} className="px-2 text-2xl text-zinc-500" aria-label="Close">×</button>
        </div>

        <button
          type="button"
          aria-pressed={rest}
          onClick={() => setRest(!rest)}
          className={`mb-4 w-full rounded-xl py-2.5 text-sm font-semibold ${rest ? "bg-sky-400 text-zinc-950" : "bg-white/5 text-zinc-300"}`}
        >
          {rest ? "Rest day ✓" : "Rest day"}
        </button>

        {!rest && (
          <div className="space-y-4">
            {slots.map((s, i) => (
              <div key={i} className="rounded-2xl bg-white/5 p-3">
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {WHEN_ORDER.map((w) => (
                    <Pill key={w} on={s.when === w} onClick={() => set(i, { when: w })}>{WHEN_LABEL[w]}</Pill>
                  ))}
                </div>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {places.map((p) => (
                    <Pill key={p} on={s.place === p} onClick={() => set(i, { place: s.place === p ? "" : p })}>{p}</Pill>
                  ))}
                </div>
                <input
                  value={places.includes(s.place) ? "" : s.place}
                  onChange={(e) => set(i, { place: e.target.value })}
                  placeholder="Somewhere else…"
                  className="mb-2 w-full rounded-xl bg-zinc-800 px-3 py-2 text-sm placeholder:text-zinc-500"
                />
                <input
                  value={s.classes}
                  onChange={(e) => set(i, { classes: e.target.value })}
                  placeholder="Classes, e.g. Reformer, HIIT (optional)"
                  className="w-full rounded-xl bg-zinc-800 px-3 py-2 text-sm placeholder:text-zinc-500"
                />
                {slots.length > 1 && (
                  <button type="button" onClick={() => setSlots((xs) => xs.filter((_, n) => n !== i))} className="mt-2 text-xs text-zinc-500">
                    Remove
                  </button>
                )}
              </div>
            ))}
            {slots.length < 4 && (
              <button type="button" onClick={() => setSlots((xs) => [...xs, { when: "evening", place: "", classes: "" }])} className="text-sm font-medium text-lime-400">
                + Somewhere else that day
              </button>
            )}
          </div>
        )}

        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note (optional)"
          className="mt-4 w-full rounded-xl bg-white/5 px-3 py-2.5 text-sm placeholder:text-zinc-500"
        />

        {error && <p className="mt-2 text-sm text-rose-400">Couldn&apos;t save. Check your connection and try again.</p>}
        <div className="mt-4 grid gap-2">
          <button type="button" disabled={pending} onClick={() => save("day")} className="btn-primary w-full">
            Save for this day
          </button>
          <button type="button" disabled={pending} onClick={() => save("usual")} className="w-full rounded-xl bg-white/5 py-2.5 text-sm font-semibold text-zinc-200">
            Save as every {weekday}
          </button>
          {!shown.usual && (
            <button type="button" disabled={pending} onClick={() => save("reset")} className="py-1.5 text-sm text-zinc-400">
              Back to your usual {weekday}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-full px-3 py-1 text-sm font-medium ${on ? "bg-lime-400 text-zinc-950" : "bg-zinc-800 text-zinc-300"}`}
    >
      {children}
    </button>
  );
}
