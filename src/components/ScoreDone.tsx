"use client";

import { useState, useTransition } from "react";
import { dismissScoresAction } from "@/app/actions";

/** "Score your sessions" on Home with a Done button that puts these sessions away, on every device. */
export default function ScoreDone({ keys, children }: { keys: string[]; children: React.ReactNode }) {
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState(false);
  const [, start] = useTransition();
  if (hidden) return null;
  return (
    <section className="card mb-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="label">Score your sessions</h2>
        <button
          type="button"
          onClick={() => {
            setHidden(true);
            setError(false);
            start(async () => {
              try {
                await dismissScoresAction(keys);
              } catch {
                setHidden(false);
                setError(true);
              }
            });
          }}
          className="rounded-lg bg-white/5 px-3 py-1.5 text-sm font-medium text-zinc-200 active:bg-white/10"
        >
          Done
        </button>
      </div>
      {error && <p className="mb-2 text-xs text-rose-400">Couldn&apos;t save. Check your connection and tap again.</p>}
      {children}
    </section>
  );
}
