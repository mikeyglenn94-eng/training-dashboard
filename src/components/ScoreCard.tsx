"use client";

import { useState, useTransition } from "react";
import { saveScoreAction } from "@/app/actions";
import { SCORE_WORDS } from "@/lib/score-core";

type Initial = { self: number | null; ateBefore: boolean | null; note: string } | null;

/**
 * His own score for one session: tap 1–5, then "Ate before?". Saves on every tap.
 * `compact` is the Home version (no note, no plan score); the full one sits on the session pages.
 */
export default function ScoreCard({
  sessionKey,
  day,
  kind,
  initial,
  plan,
  compact = false,
}: {
  sessionKey: string;
  day: string;
  kind: "run" | "strength";
  initial: Initial;
  plan?: { score: number; reasons: string[] } | null;
  compact?: boolean;
}) {
  const [self, setSelf] = useState(initial?.self ?? null);
  const [ate, setAte] = useState(initial?.ateBefore ?? null);
  const [note, setNote] = useState(initial?.note ?? "");
  const [saved, setSaved] = useState(initial?.note ?? "");
  const [error, setError] = useState(false);
  const [, start] = useTransition();

  const save = (fields: Parameters<typeof saveScoreAction>[3]) =>
    start(async () => {
      try {
        await saveScoreAction(sessionKey, day, kind, fields);
        setError(false);
      } catch {
        setError(true);
      }
    });

  const scale = (
    <div className="grid grid-cols-5 gap-1.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={self === n}
          onClick={() => {
            setSelf(n);
            save({ self: n });
          }}
          className={`rounded-xl py-2 text-center ${self === n ? "bg-lime-400 text-zinc-950" : "bg-white/5 text-zinc-200 active:bg-white/10"}`}
        >
          <span className="block text-lg font-bold leading-tight">{n}</span>
          <span className={`block text-[10px] ${self === n ? "text-zinc-800" : "text-zinc-500"}`}>{SCORE_WORDS[n]}</span>
        </button>
      ))}
    </div>
  );

  const ateRow = (
    <div className="mt-2.5 flex items-center gap-2 text-sm">
      <span className="flex-1 text-zinc-400">Ate in the 2 hours before?</span>
      {([true, false] as const).map((v) => (
        <button
          key={String(v)}
          type="button"
          aria-pressed={ate === v}
          onClick={() => {
            setAte(v);
            save({ ateBefore: v });
          }}
          className={`rounded-lg px-3.5 py-1.5 font-medium ${ate === v ? "bg-lime-400 text-zinc-950" : "bg-white/5 text-zinc-300 active:bg-white/10"}`}
        >
          {v ? "Yes" : "No"}
        </button>
      ))}
    </div>
  );

  const err = error && <p className="mt-2 text-xs text-rose-400">Couldn&apos;t save. Check your connection and tap again.</p>;

  if (compact) {
    return (
      <div>
        {scale}
        {self != null && ateRow}
        {err}
      </div>
    );
  }

  return (
    <section className="card mb-3">
      <h2 className="label mb-2">How did it go?</h2>
      {scale}
      {ateRow}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => {
          if (note !== saved) {
            setSaved(note);
            save({ note });
          }
        }}
        placeholder="A word or two (optional): heavy legs, felt fresh…"
        maxLength={500}
        className="mt-3 w-full rounded-xl bg-white/5 px-3 py-2.5 text-sm placeholder:text-zinc-500"
      />
      {err}
      {plan && (
        <div className="mt-4 border-t border-white/5 pt-3">
          <div className="flex items-baseline justify-between">
            <p className="label">Plan score</p>
            <p className="text-lg font-bold tabular-nums">
              {plan.score % 1 ? plan.score.toFixed(1) : plan.score}
              <span className="text-sm font-semibold text-zinc-500">/5</span>
            </p>
          </div>
          <ul className="mt-1 space-y-0.5 text-sm text-zinc-300">
            {plan.reasons.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
          <p className="mt-1.5 text-xs text-zinc-500">
            {kind === "run"
              ? "How closely the run matched the plan: distance, and pace for every part with a target. Too fast counts against it too."
              : "How closely the session matched the plan: sets done, and Board lifts set by set against their targets."}
          </p>
        </div>
      )}
    </section>
  );
}
