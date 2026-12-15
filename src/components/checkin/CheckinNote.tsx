"use client";

import { useEffect, useState } from "react";

/** The coach's few lines on top of the check-in: fetched (and written the first time) after the page shows. */
// On a past day (Home's ‹) only the note written that day shows: nothing is written for it now.
export default function CheckinNote({ initial, kind, week, past }: { initial: string | null; kind: string; week: string; past?: boolean }) {
  const [note, setNote] = useState<string | null>(initial);
  const [state, setState] = useState<"loading" | "done" | "none">(initial ? "done" : past ? "none" : "loading");
  useEffect(() => {
    if (initial || past) return;
    let gone = false;
    fetch("/api/checkin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, week }) })
      .then((r) => r.json())
      .then((j: { note: string | null }) => {
        if (gone) return;
        setNote(j.note);
        setState(j.note ? "done" : "none");
      })
      .catch(() => !gone && setState("none"));
    return () => {
      gone = true;
    };
  }, [initial, kind, week, past]);
  if (state === "none") return null;
  return (
    <div className="mb-3 rounded-xl bg-lime-400/10 px-3 py-2.5 text-[15px] leading-snug text-zinc-100">
      {state === "loading" ? <span className="animate-pulse text-zinc-400">Your coach is writing a note…</span> : note}
    </div>
  );
}
