"use client";

import { useState } from "react";

export type ChartData = {
  weeks: number;
  currentWeek: number;
  bands: { from: number; to: number; label: string }[];
  /** [slot][week-1] */
  plannedSlots: (number | null)[][];
  actualSlots: (number | null)[][];
  slotLabels: string[];
  course: number[];
  actualE1RM: (number | null)[];
  volPlanned: number[];
  volActual: (number | null)[];
};

const COLORS = ["#a3e635", "#38bdf8", "#f472b6", "#fbbf24", "#a78bfa", "#34d399", "#fb923c", "#e4e4e7"];
const W = 340;
const H = 210;
const L = 34;
const R = 10;
const T = 22;
const B = 24;

type Tab = "sets" | "e1rm" | "volume";

export default function LiftChart({ d }: { d: ChartData }) {
  const [tab, setTab] = useState<Tab>("sets");
  const x = (w: number) => L + ((w - 0.5) * (W - L - R)) / d.weeks;
  const slotW = (W - L - R) / d.weeks;

  const vals =
    tab === "sets"
      ? [...d.plannedSlots.flat(), ...d.actualSlots.flat(), ...d.course]
      : tab === "e1rm"
        ? [...d.course, ...d.actualE1RM]
        : [...d.volPlanned, ...d.volActual, 0];
  const nums = vals.filter((v): v is number => v != null && Number.isFinite(v));
  let lo = Math.min(...nums);
  let hi = Math.max(...nums);
  if (tab !== "volume") {
    const pad = Math.max(2, (hi - lo) * 0.08);
    lo -= pad;
    hi += pad;
  } else hi *= 1.08;
  if (!(hi > lo)) hi = lo + 1;
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = [lo, (lo + hi) / 2, hi];
  const fmt = (v: number) => (tab === "volume" ? (v >= 1000 ? `${(v / 1000).toFixed(1)}t` : `${Math.round(v)}`) : `${Math.round(v)}`);

  const line = (vs: (number | null)[]) => {
    // Breaks at gaps so weeks without data are not joined up.
    const segs: string[][] = [];
    let cur: string[] = [];
    vs.forEach((v, i) => {
      if (v == null) { if (cur.length) segs.push(cur); cur = []; return; }
      cur.push(`${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`);
    });
    if (cur.length) segs.push(cur);
    return segs;
  };

  return (
    <div>
      <div role="tablist" className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-white/5 p-1 text-sm">
        {(["sets", "e1rm", "volume"] as Tab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-lg py-1.5 font-medium ${tab === t ? "bg-zinc-800 text-zinc-100" : "text-zinc-400"}`}
          >
            {t === "sets" ? "Sets" : t === "e1rm" ? "e1RM" : "Volume"}
          </button>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${tab} chart by week`}>
        {d.bands.map((b, i) => (
          <g key={i}>
            <rect x={x(b.from) - slotW / 2} y={T - 14} width={(b.to - b.from + 1) * slotW} height={H - T - B + 14} fill={i % 2 ? "#ffffff06" : "#ffffff0d"} />
            <text x={x(b.from) - slotW / 2 + 4} y={T - 4} fontSize="9.5" fill="#a1a1aa">{b.label}</text>
          </g>
        ))}
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#27272a" />
            <text x={L - 4} y={y(v) + 3} fontSize="9.5" textAnchor="end" fill="#71717a">{fmt(v)}</text>
          </g>
        ))}
        {Array.from({ length: d.weeks }, (_, i) => (
          <text key={i} x={x(i + 1)} y={H - 8} fontSize="10" textAnchor="middle" fill={i + 1 === d.currentWeek ? "#a3e635" : "#71717a"} fontWeight={i + 1 === d.currentWeek ? 700 : 400}>
            W{i + 1}
          </text>
        ))}
        {d.currentWeek >= 1 && d.currentWeek <= d.weeks && (
          <line x1={x(d.currentWeek)} x2={x(d.currentWeek)} y1={T - 14} y2={H - B} stroke="#a3e635" strokeOpacity="0.35" strokeWidth="1" />
        )}

        {tab === "sets" && (
          <>
            {line(d.course).map((s, i) => (
              <polyline key={`c${i}`} points={s.join(" ")} fill="none" stroke="#71717a" strokeWidth="1.5" strokeDasharray="2 3" />
            ))}
            {d.plannedSlots.map((vs, k) => (
              <g key={`p${k}`}>
                {line(vs).map((s, i) => (
                  <polyline key={i} points={s.join(" ")} fill="none" stroke={COLORS[k % COLORS.length]} strokeOpacity="0.7" strokeWidth="1.5" strokeDasharray="4 3" />
                ))}
                {vs.map((v, i) => v != null && <circle key={i} cx={x(i + 1)} cy={y(v)} r="2.6" fill="#09090b" stroke={COLORS[k % COLORS.length]} strokeWidth="1.4" />)}
              </g>
            ))}
            {d.actualSlots.map((vs, k) => (
              <g key={`a${k}`}>
                {line(vs).map((s, i) => (
                  <polyline key={i} points={s.join(" ")} fill="none" stroke={COLORS[k % COLORS.length]} strokeWidth="2.2" strokeLinejoin="round" />
                ))}
                {vs.map((v, i) => v != null && <circle key={i} cx={x(i + 1)} cy={y(v)} r="3" fill={COLORS[k % COLORS.length]} />)}
              </g>
            ))}
          </>
        )}

        {tab === "e1rm" && (
          <>
            {line(d.course).map((s, i) => (
              <polyline key={`c${i}`} points={s.join(" ")} fill="none" stroke="#a1a1aa" strokeWidth="1.8" strokeDasharray="4 3" />
            ))}
            {d.course.map((v, i) => <circle key={`cp${i}`} cx={x(i + 1)} cy={y(v)} r="2.6" fill="#09090b" stroke="#a1a1aa" strokeWidth="1.4" />)}
            {line(d.actualE1RM).map((s, i) => (
              <polyline key={`a${i}`} points={s.join(" ")} fill="none" stroke="#a3e635" strokeWidth="2.5" strokeLinejoin="round" />
            ))}
            {d.actualE1RM.map((v, i) => v != null && <circle key={`ap${i}`} cx={x(i + 1)} cy={y(v)} r="3.2" fill="#a3e635" />)}
          </>
        )}

        {tab === "volume" &&
          d.volPlanned.map((v, i) => {
            const bw = Math.min(14, slotW * 0.32);
            const a = d.volActual[i];
            return (
              <g key={i}>
                <rect x={x(i + 1) - bw - 1} y={y(v)} width={bw} height={Math.max(0, y(0) - y(v))} fill="none" stroke="#a1a1aa" strokeDasharray="3 2" rx="2" />
                {a != null && <rect x={x(i + 1) + 1} y={y(a)} width={bw} height={Math.max(0, y(0) - y(a))} fill="#a3e635" rx="2" />}
              </g>
            );
          })}
      </svg>

      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-zinc-400">
        {tab === "sets" && (
          <>
            {d.slotLabels.map((s, k) => (
              <span key={k} className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ background: COLORS[k % COLORS.length] }} />
                {s}
              </span>
            ))}
            <span>Dashed = plan · solid = lifted · grey = e1RM course</span>
          </>
        )}
        {tab === "e1rm" && <span>Grey dashed = planned course · green = best e1RM you logged that week</span>}
        {tab === "volume" && <span>Outline = planned · green = lifted (kg × reps per week)</span>}
      </div>
    </div>
  );
}
