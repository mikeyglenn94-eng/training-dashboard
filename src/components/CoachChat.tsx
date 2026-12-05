"use client";

import { useEffect, useRef, useState } from "react";
import Formatted from "./Formatted";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

type Line = { role: "user" | "assistant"; text: string };

const SUGGESTIONS = [
  "What's left this week?",
  "Move this to tomorrow",
  "Log my sets: ",
  "Here's my coach's plan for next week:\n",
];

/** Floating chat button on every page; opens the Coach chat over the current screen. */
export default function CoachBubble() {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();
  const path = usePathname();
  const search = useSearchParams();
  const page = path + (search.size ? `?${search}` : "");

  // Load the conversation the first time the panel opens.
  useEffect(() => {
    if (!open || lines) return;
    fetch("/api/coach")
      .then((r) => r.json())
      .then((d) => setLines(d.lines ?? []))
      .catch(() => setLines([]));
  }, [open, lines]);

  // Half-height panel at the bottom (or nearly full when expanded), kept above the phone keyboard.
  // The page above stays usable, and gets extra room at the bottom so nothing hides under the panel.
  useEffect(() => {
    if (!open) return;
    const vv = window.visualViewport;
    const fit = () => {
      const vh = vv?.height ?? window.innerHeight;
      const full = vh - 48;
      const height = Math.round(expanded ? full : Math.min(full, Math.max(300, window.innerHeight * 0.5)));
      setBox({ top: (vv?.offsetTop ?? 0) + vh - height, height });
      document.body.style.paddingBottom = `${height}px`;
    };
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      document.body.style.paddingBottom = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open, expanded]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [lines, status, open]);

  async function send(text: string) {
    text = text.trim();
    if (!text || busy) return;
    setBusy(true);
    setError("");
    setStatus("Thinking");
    setDraft("");
    setLines((l) => [...(l ?? []), { role: "user", text }, { role: "assistant", text: "" }]);
    const editLast = (fn: (t: string) => string) =>
      setLines((l) => {
        const copy = (l ?? []).slice();
        const last = copy[copy.length - 1];
        copy[copy.length - 1] = { ...last, text: fn(last.text) };
        return copy;
      });
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, page }),
      });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't reach the coach.");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const ev = JSON.parse(buf.slice(0, nl));
          buf = buf.slice(nl + 1);
          if (ev.t === "text") {
            setStatus("");
            editLast((t) => t + ev.v);
          } else if (ev.t === "tool") {
            setStatus(ev.v);
            // Text after a tool starts a new paragraph.
            editLast((t) => (t && !t.endsWith("\n\n") ? t + "\n\n" : t));
          } else if (ev.t === "changed") router.refresh(); // show the change on the page behind
          else if (ev.t === "error") setError(ev.v);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
      setStatus("");
      setLines((l) => (l ?? []).filter((x, i, all) => !(i === all.length - 1 && x.role === "assistant" && !x.text.trim())));
    }
  }

  async function reset() {
    if (busy || !confirm("Start a new chat?")) return;
    await fetch("/api/coach", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reset: true }) });
    setLines([]);
    setError("");
  }

  if (!open)
    return (
      <button
        onClick={() => setOpen(true)}
        aria-label="Open coach chat"
        className="fixed right-4 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-lime-400 text-zinc-950 shadow-lg shadow-black/40 active:scale-95"
        style={{ bottom: "calc(76px + env(safe-area-inset-bottom))" }}
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z" />
        </svg>
      </button>
    );

  return (
    <div className="pointer-events-none fixed inset-0 z-50">
      <div
        className="pointer-events-auto absolute inset-x-0 mx-auto flex max-w-lg flex-col rounded-t-3xl border-t border-white/15 bg-zinc-950 shadow-[0_-12px_40px_rgba(0,0,0,0.6)]"
        style={box ? { top: box.top, height: box.height } : { top: "50vh", bottom: 0 }}
      >
        <div className="flex items-center justify-between border-b border-white/5 px-4 py-2.5">
          <h2 className="text-base font-semibold">Coach</h2>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setExpanded((x) => !x)}
              className="px-1 text-zinc-400 active:text-zinc-200"
              aria-label={expanded ? "Make chat smaller" : "Make chat bigger"}
            >
              <svg viewBox="0 0 24 24" className={`h-5 w-5 transition ${expanded ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 15l6-6 6 6" />
              </svg>
            </button>
            {!!lines?.length && (
              <button onClick={reset} className="text-sm text-zinc-400 active:text-zinc-200">
                New chat
              </button>
            )}
            <button onClick={() => setOpen(false)} className="px-1 text-2xl leading-none text-zinc-500" aria-label="Close">
              ×
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3">
          {lines === null ? (
            <p className="text-zinc-500">Loading…</p>
          ) : lines.length === 0 ? (
            <div className="space-y-2">
              <p className="mb-3 text-zinc-400">Quick admin: move or change sessions, log sets, load a plan. It knows which screen you&apos;re on.</p>
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => (s.endsWith(" ") || s.endsWith("\n") ? (setDraft(s), input.current?.focus()) : send(s))}
                  className="block w-full rounded-xl border border-white/10 px-4 py-3 text-left text-zinc-200 active:bg-white/5"
                >
                  {s.trim()}
                </button>
              ))}
            </div>
          ) : (
            lines.map((l, i) =>
              l.role === "user" ? (
                <div key={i} className="ml-10 whitespace-pre-wrap rounded-2xl rounded-br-md bg-lime-400 px-4 py-2.5 text-zinc-950">
                  {l.text}
                </div>
              ) : (
                <div key={i} className="mr-6 rounded-2xl rounded-bl-md bg-zinc-900 px-4 py-2.5 text-zinc-100">
                  <Formatted text={l.text} />
                </div>
              ),
            )
          )}
          {status && <p className="animate-pulse text-sm text-zinc-400">{status}…</p>}
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <div ref={end} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
          className="border-t border-white/5 px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
        >
          <div className="flex items-end gap-2">
            <textarea
              ref={input}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
                  e.preventDefault();
                  send(draft);
                }
              }}
              rows={Math.min(5, Math.max(1, draft.split("\n").length))}
              placeholder="Message your coach"
              className="input max-h-40 flex-1 resize-none py-2.5"
              maxLength={8000}
            />
            <button disabled={busy || !draft.trim()} className="btn-primary px-4 py-2.5 disabled:opacity-40" aria-label="Send">
              ↑
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
