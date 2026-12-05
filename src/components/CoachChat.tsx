"use client";

import { Fragment, useEffect, useRef, useState } from "react";

type Line = { role: "user" | "assistant"; text: string };

const SUGGESTIONS = [
  "What's left this week?",
  "How did this week go?",
  "Here's my coach's plan for next week:",
  "What did I bench last time?",
];

export default function CoachChat({ initial }: { initial: Line[] }) {
  const [lines, setLines] = useState<Line[]>(initial);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [lines, status]);

  async function send(text: string) {
    text = text.trim();
    if (!text || busy) return;
    setBusy(true);
    setError("");
    setStatus("Thinking");
    setDraft("");
    setLines((l) => [...l, { role: "user", text }, { role: "assistant", text: "" }]);
    const add = (v: string) =>
      setLines((l) => {
        const copy = l.slice();
        const last = copy[copy.length - 1];
        copy[copy.length - 1] = { ...last, text: last.text + v };
        return copy;
      });
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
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
            add(ev.v);
          } else if (ev.t === "tool") {
            setStatus(ev.v);
            // Keep text that comes after a tool on a new paragraph.
            setLines((l) => {
              const copy = l.slice();
              const last = copy[copy.length - 1];
              if (last.text && !last.text.endsWith("\n\n")) copy[copy.length - 1] = { ...last, text: last.text + "\n\n" };
              return copy;
            });
          } else if (ev.t === "error") setError(ev.v);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
      setStatus("");
      setLines((l) => l.filter((x, i) => !(i === l.length - 1 && x.role === "assistant" && !x.text.trim())));
      box.current?.focus();
    }
  }

  async function reset() {
    if (busy || !confirm("Start a new chat? The current one will be cleared from this screen.")) return;
    await fetch("/api/coach", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reset: true }) });
    setLines([]);
    setError("");
  }

  return (
    <div className="pb-24">
      <div className="mb-3 flex justify-end">
        {lines.length > 0 && (
          <button onClick={reset} className="text-sm text-zinc-400 active:text-zinc-200">
            New chat
          </button>
        )}
      </div>

      {lines.length === 0 && (
        <div className="space-y-2">
          <p className="mb-3 text-zinc-400">Ask about your training, change your plan, log sets, or send workouts to your watch.</p>
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => (s.endsWith(":") ? (setDraft(s + "\n"), box.current?.focus()) : send(s))}
              className="block w-full rounded-xl border border-white/10 px-4 py-3 text-left text-zinc-200 active:bg-white/5"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {lines.map((l, i) =>
          l.role === "user" ? (
            <div key={i} className="ml-10 whitespace-pre-wrap rounded-2xl rounded-br-md bg-lime-400 px-4 py-2.5 text-zinc-950">
              {l.text}
            </div>
          ) : (
            <div key={i} className="mr-6 rounded-2xl rounded-bl-md bg-zinc-900 px-4 py-2.5 text-zinc-100">
              <Formatted text={l.text} />
            </div>
          ),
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
        className="fixed inset-x-0 z-30 border-t border-white/5 bg-zinc-950/95 px-3 py-2 backdrop-blur"
        style={{ bottom: "calc(62px + env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto flex max-w-lg items-end gap-2">
          <textarea
            ref={box}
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
  );
}

/** Light formatting for replies: paragraphs, "- " bullet lines and **bold**. */
function Formatted({ text }: { text: string }) {
  const bold = (s: string) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
    );
  return (
    <div className="space-y-2 leading-relaxed">
      {text
        .trim()
        .split(/\n{2,}/)
        .map((para, i) => {
          const rows = para.split("\n");
          if (rows.every((r) => /^\s*([-•*]|\d+[.)])\s+/.test(r)))
            return (
              <ul key={i} className="list-disc space-y-1 pl-5">
                {rows.map((r, j) => <li key={j}>{bold(r.replace(/^\s*([-•*]|\d+[.)])\s+/, ""))}</li>)}
              </ul>
            );
          return (
            <p key={i} className="whitespace-pre-wrap">
              {bold(para.replace(/^#+\s*/gm, ""))}
            </p>
          );
        })}
    </div>
  );
}
