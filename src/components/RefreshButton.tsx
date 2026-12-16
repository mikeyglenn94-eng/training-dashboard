"use client";

import { useTransition } from "react";
import { refreshData } from "@/app/actions";

/** Checks Strava and WHOOP for anything new, then shows it. Spins while it works. */
export default function RefreshButton() {
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      onClick={() => start(() => refreshData())}
      disabled={busy}
      aria-label={busy ? "Checking for new data" : "Check for new data"}
      title="Check Strava and WHOOP for new data"
      className="rounded-lg px-2.5 py-1 text-zinc-400 active:bg-white/10 disabled:opacity-60"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={busy ? "animate-spin" : ""} aria-hidden>
        <path d="M21 12a9 9 0 1 1-2.64-6.36" />
        <path d="M21 3v6h-6" />
      </svg>
    </button>
  );
}
