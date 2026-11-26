"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { removeLift, reorderLifts } from "@/app/strength/actions";
import Spark from "./Spark";

export type Item = {
  id: string;
  name: string;
  line: string;
  sub: string;
  goal: string;
  spark: number[];
  status: string;
  badge: boolean;
  href: string;
};

const CHIP: Record<string, string> = {
  ahead: "bg-lime-400/15 text-lime-400",
  "on plan": "bg-sky-400/15 text-sky-300",
  behind: "bg-rose-400/15 text-rose-300",
  "not started": "bg-white/5 text-zinc-400",
  "set up": "bg-amber-400/15 text-amber-300",
};

export default function LiftList({ blockId, items }: { blockId: number; items: Item[] }) {
  const [list, setList] = useState(items);
  const [dragging, setDragging] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [, start] = useTransition();
  const refs = useRef(new Map<string, HTMLLIElement>());
  // The latest order, readable from the drag handlers.
  const order = useRef(items);
  const apply = (next: Item[]) => {
    order.current = next;
    setList(next);
  };

  // Reorder: drag the grip (works with touch and mouse, no hold needed).
  const grip = (id: string) => (e: React.PointerEvent) => {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDragging(id);
    setOpen(null);
    navigator.vibrate?.(10);
    const move = (ev: PointerEvent) => {
      const cur = order.current;
      const from = cur.findIndex((x) => x.id === id);
      let to = from;
      cur.forEach((x, i) => {
        const r = refs.current.get(x.id)?.getBoundingClientRect();
        if (!r) return;
        if (i < from && ev.clientY < r.top + r.height / 2) to = Math.min(to, i);
        if (i > from && ev.clientY > r.top + r.height / 2) to = Math.max(to, i);
      });
      if (to !== from) {
        const next = [...cur];
        const [m] = next.splice(from, 1);
        next.splice(to, 0, m);
        apply(next);
      }
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setDragging(null);
      const ids = order.current.map((x) => x.id);
      if (ids.join() !== items.map((x) => x.id).join()) start(() => reorderLifts(blockId, ids));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const remove = (id: string) => {
    apply(order.current.filter((x) => x.id !== id));
    setOpen(null);
    start(() => removeLift(blockId, id));
  };

  return (
    <ul className="space-y-2">
      {list.map((it) => (
        <li
          key={it.id}
          ref={(el) => { if (el) refs.current.set(it.id, el); else refs.current.delete(it.id); }}
          className={`relative overflow-hidden rounded-2xl ${dragging === it.id ? "z-10 scale-[1.02] shadow-2xl ring-1 ring-lime-400/60" : ""} transition-transform`}
        >
          <button
            onClick={() => remove(it.id)}
            className="absolute inset-y-0 right-0 w-24 bg-rose-500 text-sm font-semibold text-white"
            tabIndex={open === it.id ? 0 : -1}
            aria-hidden={open !== it.id}
          >
            Remove
          </button>
          <SwipeRow open={open === it.id} onOpen={(o) => setOpen(o ? it.id : null)}>
            <div className="card flex items-center gap-3 rounded-2xl bg-zinc-900">
              <Link href={it.href} className="flex min-w-0 flex-1 items-center gap-3" draggable={false}>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate font-semibold">
                    {it.name}
                    {it.badge && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-label="Suggestion waiting" />}
                  </p>
                  <p className="truncate text-sm text-zinc-300 tabular-nums">{it.line}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${CHIP[it.status] ?? CHIP["not started"]}`}>{it.sub}</span>
                    {it.goal && <span className="truncate text-xs text-zinc-500">{it.goal}</span>}
                  </div>
                </div>
                {it.spark.length > 1 && <Spark values={it.spark} />}
              </Link>
              <span
                onPointerDown={grip(it.id)}
                className="-mr-1 cursor-grab touch-none select-none px-1 py-3 text-xl leading-none text-zinc-600"
                aria-label={`Drag to reorder ${it.name}`}
              >
                ⠿
              </span>
            </div>
          </SwipeRow>
        </li>
      ))}
    </ul>
  );
}

/** Swipe left to reveal Remove. Taps still work when nothing moved. */
function SwipeRow({ open, onOpen, children }: { open: boolean; onOpen: (o: boolean) => void; children: React.ReactNode }) {
  const [dx, setDx] = useState<number | null>(null);
  const st = useRef<{ x: number; y: number; dir: "h" | "v" | null; moved: boolean } | null>(null);
  const base = open ? -96 : 0;
  return (
    <div
      className="relative touch-pan-y"
      style={{ transform: `translateX(${dx ?? base}px)`, transition: dx == null ? "transform 180ms" : "none" }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("[aria-label^='Drag']")) return;
        st.current = { x: e.clientX, y: e.clientY, dir: null, moved: false };
      }}
      onPointerMove={(e) => {
        const s = st.current;
        if (!s) return;
        const mx = e.clientX - s.x;
        const my = e.clientY - s.y;
        if (!s.dir && Math.hypot(mx, my) > 8) s.dir = Math.abs(mx) > Math.abs(my) ? "h" : "v";
        if (s.dir === "h") {
          s.moved = true;
          setDx(Math.min(0, Math.max(-120, base + mx)));
        }
      }}
      onPointerUp={() => {
        const s = st.current;
        st.current = null;
        if (s?.moved && dx != null) onOpen(dx < -48);
        setDx(null);
      }}
      onPointerCancel={() => { st.current = null; setDx(null); }}
      onClickCapture={(e) => {
        // A swipe, or a tap while open, should not follow the link.
        if (open || dx != null) { e.preventDefault(); e.stopPropagation(); onOpen(false); }
      }}
    >
      {children}
    </div>
  );
}
