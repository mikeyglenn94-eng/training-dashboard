"use client";

import { useEffect, useState } from "react";
import { label } from "@/lib/dates";

/** `span`: the smallest range the line's scale covers, so small wobbles don't look dramatic. */
export type Line = { id: string; name: string; unit: string; color: string; span: number; values: (number | null)[] };

const W = 340;
const H = 220;
const PAD = 10;
const KEY = "compare-lines";
const DEFAULT = ["strength", "strain", "weight"];

function fmt(l: Line, v: number) {
  if (l.id === "strength" || l.id === "running") return `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
  if (l.id === "sleep") return `${Math.floor(v)}h ${String(Math.round((v % 1) * 60)).padStart(2, "0")}m`;
  if (l.id === "recovery") return `${Math.round(v)}%`;
  if (l.id === "calories") return `${Math.round(v).toLocaleString("en-GB")} kcal`;
  return `${v.toFixed(1)}${l.unit}`;
}

/** Several trends on one chart, each scaled to its own range so their shapes can be compared. */
export default function CompareChart({ days, lines }: { days: string[]; lines: Line[] }) {
  const [on, setOn] = useState<string[]>(DEFAULT);
  const [sel, setSel] = useState<number | null>(null);

  // Remember the chosen lines on this phone.
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
        if (Array.isArray(saved)) setOn(saved.filter((x) => typeof x === "string"));
      } catch {}
    }, 0);
    return () => clearTimeout(t);
  }, []);
  function toggle(id: string) {
    const next = on.includes(id) ? on.filter((x) => x !== id) : [...on, id];
    setOn(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
  }

  const n = days.length;
  const x = (i: number) => PAD + (n === 1 ? 0 : (i / (n - 1)) * (W - 2 * PAD));
  const shown = lines.filter((l) => on.includes(l.id) && l.values.some((v) => v != null));
  const at = sel ?? n - 1;

  function pick(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((((e.clientX - r.left) / r.width) * W - PAD) / (W - 2 * PAD)) * (n - 1));
    setSel(Math.max(0, Math.min(n - 1, i)));
  }

  const paths = shown.map((l) => {
    const vals = l.values.filter((v): v is number => v != null);
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    if (hi - lo < l.span) {
      const mid = (hi + lo) / 2;
      [lo, hi] = [mid - l.span / 2, mid + l.span / 2];
    }
    const y = (v: number) => PAD + (1 - (v - lo) / (hi - lo)) * (H - 2 * PAD);
    const segs: string[][] = [];
    l.values.forEach((v, i) => {
      if (v == null) return;
      const pt = `${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      if (i > 0 && l.values[i - 1] != null && segs.length) segs[segs.length - 1].push(pt);
      else segs.push([pt]);
    });
    return { l, segs, y };
  });

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        {lines.map((l) => {
          const active = on.includes(l.id);
          const empty = !l.values.some((v) => v != null);
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => toggle(l.id)}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium ${
                active ? "border-transparent bg-white/10 text-zinc-50" : "border-white/10 text-zinc-500"
              } ${empty ? "opacity-40" : ""}`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: active ? l.color : "#52525b" }} />
              {l.name}
            </button>
          );
        })}
      </div>

      <section className="card">
        {shown.length === 0 ? (
          <p className="py-12 text-center text-sm text-zinc-500">Tap the names above to add lines.</p>
        ) : (
          <>
            <p className="label mb-2">{label(days[at], { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</p>
            <ul className="mb-3 grid grid-cols-2 gap-x-3 gap-y-1">
              {shown.map(({ id, name, color, values, unit }) => (
                <li key={id} className="flex items-center gap-2 text-sm">
                  <span className="h-0.5 w-3.5 shrink-0 rounded" style={{ background: color }} />
                  <span className="min-w-0 flex-1 truncate text-zinc-400">{name}</span>
                  <span className="font-semibold tabular-nums text-zinc-100">{values[at] != null ? fmt({ id, name, color, values, unit, span: 0 }, values[at]!) : "–"}</span>
                </li>
              ))}
            </ul>
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full touch-pan-y select-none overflow-visible"
              onPointerDown={pick}
              onPointerMove={(e) => e.buttons && pick(e)}
            >
              {[0.25, 0.5, 0.75].map((f) => (
                <line key={f} x1={PAD} x2={W - PAD} y1={PAD + f * (H - 2 * PAD)} y2={PAD + f * (H - 2 * PAD)} stroke="#27272a" />
              ))}
              <line x1={x(at)} x2={x(at)} y1={0} y2={H} stroke="#a1a1aa" strokeWidth="1" strokeDasharray="2 3" />
              {paths.map(({ l, segs, y }) => (
                <g key={l.id}>
                  {segs.map((s, i) =>
                    s.length === 1 ? (
                      <circle key={i} cx={s[0].split(",")[0]} cy={s[0].split(",")[1]} r="2" fill={l.color} />
                    ) : (
                      <polyline key={i} points={s.join(" ")} fill="none" stroke={l.color} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
                    ),
                  )}
                  {l.values[at] != null && <circle cx={x(at)} cy={y(l.values[at]!)} r="4" fill="#09090b" stroke={l.color} strokeWidth="2" />}
                </g>
              ))}
            </svg>
            <div className="mt-1 flex justify-between text-[11px] text-zinc-500">
              <span>{label(days[0], { day: "numeric", month: "short" })}</span>
              <span>{label(days[n - 1], { day: "numeric", month: "short" })}</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-zinc-500">
              Each line uses its own scale (its low to its high in this range, with a minimum so small wobbles stay small), so you can compare when they rise and fall. Tap or slide to read the values.
            </p>
          </>
        )}
      </section>
    </>
  );
}
