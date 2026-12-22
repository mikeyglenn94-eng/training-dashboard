"use client";

import { useEffect, useRef, useState } from "react";
import Formatted from "./Formatted";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

type Line = { role: "user" | "assistant"; text: string; photos?: number; thumbs?: string[] };
type Photo = { media_type: "image/jpeg"; data: string; url: string };

const PHOTO = "Add a workout from a photo";
const SUGGESTIONS = [
  PHOTO,
  "What's left this week?",
  "Move this to tomorrow",
  "Log my sets: ",
  "Here's my coach's plan for next week:\n",
];

const MAX_PHOTOS = 4;
const MAX_SIDE = 1800;

/** Shrink a picked or pasted image to a JPEG small enough to send (long side ≤ 1800 px). */
async function shrink(file: Blob): Promise<Photo> {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // transparent PNGs would turn black as JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", 0.85);
    return { media_type: "image/jpeg", data: url.slice(url.indexOf(",") + 1), url };
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** Floating chat button on every page; opens the Coach chat over the current screen. */
export default function CoachBubble() {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [box, setBox] = useState<{ top: number; height: number; side?: boolean } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const picker = useRef<HTMLInputElement>(null);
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
      // A big screen: a panel down the right-hand side, the page beside it stays usable.
      if (window.innerWidth >= 1024) {
        setBox({ top: 0, height: window.innerHeight, side: true });
        document.body.style.paddingBottom = "";
        document.body.style.paddingRight = "420px";
        return;
      }
      document.body.style.paddingRight = "";
      const vh = vv?.height ?? window.innerHeight;
      const full = vh - 48;
      const height = Math.round(expanded ? full : Math.min(full, Math.max(300, window.innerHeight * 0.5)));
      setBox({ top: (vv?.offsetTop ?? 0) + vh - height, height });
      document.body.style.paddingBottom = `${height}px`;
    };
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    window.addEventListener("resize", fit);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      document.body.style.paddingBottom = "";
      document.body.style.paddingRight = "";
      window.removeEventListener("resize", fit);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, expanded]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [lines, status, open]);

  async function addPhotos(files: Iterable<Blob>) {
    const list = [...files].filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    setError("");
    try {
      const shrunk = await Promise.all(list.slice(0, MAX_PHOTOS).map(shrink));
      setPhotos((p) => [...p, ...shrunk].slice(0, MAX_PHOTOS));
    } catch {
      setError("Couldn't open that picture. Try a screenshot instead.");
    }
  }

  async function send(text: string) {
    text = text.trim();
    const sending = photos;
    if ((!text && !sending.length) || busy) return;
    setBusy(true);
    setError("");
    setStatus(sending.length ? "Reading the photo" : "Thinking");
    setDraft("");
    setPhotos([]);
    setLines((l) => [
      ...(l ?? []),
      { role: "user", text, ...(sending.length ? { photos: sending.length, thumbs: sending.map((p) => p.url) } : {}) },
      { role: "assistant", text: "" },
    ]);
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
        body: JSON.stringify({ text, page, photos: sending.map(({ media_type, data }) => ({ media_type, data })) }),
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
        className="fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-30 flex h-12 w-12 items-center justify-center rounded-full bg-lime-400 text-zinc-950 shadow-lg shadow-black/40 active:scale-95 lg:right-6 lg:bottom-6"
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z" />
        </svg>
      </button>
    );

  return (
    <div className="pointer-events-none fixed inset-0 z-50">
      <div
        className={`pointer-events-auto absolute flex flex-col bg-zinc-950 ${box?.side ? "right-0 w-[420px] border-l border-white/10 shadow-[-12px_0_40px_rgba(0,0,0,0.5)]" : "inset-x-0 mx-auto max-w-lg rounded-t-3xl border-t border-white/15 shadow-[0_-12px_40px_rgba(0,0,0,0.6)]"}`}
        style={box ? { top: box.top, height: box.height } : { top: "50vh", bottom: 0 }}
      >
        <div className="flex items-center justify-between border-b border-white/5 px-4 py-2.5">
          <h2 className="text-base font-semibold">Coach</h2>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setExpanded((x) => !x)}
              className={`px-1 text-zinc-400 active:text-zinc-200 ${box?.side ? "hidden" : ""}`}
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
              <p className="mb-3 text-zinc-400">
                Quick admin: move or change sessions, log sets, load a plan, or send a photo of a workout to add it. It knows which screen you&apos;re on.
              </p>
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() =>
                    s === PHOTO ? picker.current?.click() : s.endsWith(" ") || s.endsWith("\n") ? (setDraft(s), input.current?.focus()) : send(s)
                  }
                  className="block w-full rounded-xl border border-white/10 px-4 py-3 text-left text-zinc-200 active:bg-white/5"
                >
                  {s.trim()}
                </button>
              ))}
            </div>
          ) : (
            lines.map((l, i) =>
              l.role === "user" ? (
                <div key={i} className="ml-10 space-y-2 whitespace-pre-wrap rounded-2xl rounded-br-md bg-lime-400 px-4 py-2.5 text-zinc-950">
                  {l.thumbs?.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {l.thumbs.map((u, j) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={j} src={u} alt="Workout photo" className="h-20 w-20 rounded-lg object-cover object-top" />
                      ))}
                    </div>
                  ) : l.photos ? (
                    <p className="text-sm font-medium">📷 {l.photos === 1 ? "Photo" : `${l.photos} photos`}</p>
                  ) : null}
                  {l.text && <p>{l.text}</p>}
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
          {!!photos.length && (
            <div className="mb-2 flex gap-2">
              {photos.map((p, i) => (
                <div key={i} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="Photo to send" className="h-16 w-16 rounded-lg object-cover object-top" />
                  <button
                    type="button"
                    onClick={() => setPhotos((all) => all.filter((_, j) => j !== i))}
                    className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-zinc-700 text-xs text-white"
                    aria-label="Remove photo"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          <input
            ref={picker}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) addPhotos(e.target.files);
              e.target.value = "";
            }}
          />
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => picker.current?.click()}
              disabled={busy || photos.length >= MAX_PHOTOS}
              className="flex h-[42px] w-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 active:bg-white/5 disabled:opacity-40"
              aria-label="Add a photo"
            >
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <circle cx="8.5" cy="10" r="1.5" />
                <path d="M21 16l-5-5-9 8" />
              </svg>
            </button>
            <textarea
              ref={input}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onPaste={(e) => {
                const files = [...e.clipboardData.files];
                if (files.some((f) => f.type.startsWith("image/"))) {
                  e.preventDefault();
                  addPhotos(files);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
                  e.preventDefault();
                  send(draft);
                }
              }}
              rows={Math.min(5, Math.max(1, draft.split("\n").length))}
              placeholder={photos.length ? "Anything to add? (optional)" : "Message your coach"}
              className="input max-h-40 flex-1 resize-none py-2.5"
              maxLength={8000}
            />
            <button disabled={busy || (!draft.trim() && !photos.length)} className="btn-primary px-4 py-2.5 disabled:opacity-40" aria-label="Send">
              ↑
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
