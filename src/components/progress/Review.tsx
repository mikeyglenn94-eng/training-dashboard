"use client";

import { useState } from "react";
import Formatted from "@/components/Formatted";

/** Claude's written review of the last 4 weeks, written on request and saved. */
export default function Review({
  initial,
  at,
  stale,
  ready,
}: {
  initial: string | null;
  at: string | null;
  stale: boolean;
  ready: boolean;
}) {
  const [text, setText] = useState(initial ?? "");
  const [when, setWhen] = useState(at);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function write() {
    setBusy(true);
    setError("");
    setText("");
    try {
      const res = await fetch("/api/insights", { method: "POST" });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? "");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let all = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        all += dec.decode(value, { stream: true });
        setText(all.replace("[[error]]", ""));
      }
      if (all.includes("[[error]]")) throw new Error();
      setWhen(new Date().toISOString());
    } catch (e) {
      setError((e instanceof Error && e.message) || "Couldn't write the review just now. Try again in a minute.");
      setText(initial ?? "");
    } finally {
      setBusy(false);
    }
  }

  const updated = when
    ? new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }).format(new Date(when))
    : null;

  return (
    <section className="card mb-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="label">Coach&apos;s review</h2>
        {ready && text && !busy && (
          <button onClick={write} className="text-sm text-lime-400">
            Update
          </button>
        )}
      </div>
      {!ready ? (
        <p className="text-sm text-zinc-400">Needs the Claude key to be set up.</p>
      ) : text ? (
        <>
          <div className="text-[15px] text-zinc-200">
            <Formatted text={text} />
          </div>
          {busy && <p className="mt-2 animate-pulse text-sm text-zinc-500">Writing…</p>}
          {!busy && updated && (
            <p className="mt-3 text-xs text-zinc-500">
              Written {updated}
              {stale && <span className="text-amber-400"> · your goals have changed since, tap Update</span>}
            </p>
          )}
        </>
      ) : busy ? (
        <p className="animate-pulse text-sm text-zinc-400">Looking at your last 4 weeks… (about 20 seconds)</p>
      ) : (
        <div>
          <p className="mb-3 text-sm text-zinc-400">A written review of your training: what&apos;s going well, patterns, and where to focus for your goals.</p>
          <button onClick={write} className="btn-primary w-full">Write my review</button>
        </div>
      )}
      {error && <p className="mt-2 text-sm text-rose-400">{error}</p>}
    </section>
  );
}
