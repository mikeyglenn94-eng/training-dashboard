"use client";

import { useState } from "react";
import { duration, label } from "@/lib/dates";
import { kindInfo } from "@/lib/sports";

export type DayInfo = {
  day: string;
  recovery: number | null;
  sleep: number | null;
  sleepPerf: number | null;
  strain: number | null;
  sessions: { name: string; kind: string; strain: number | null }[];
};

const zone = (r: number | null) => (r == null ? "none" : r >= 67 ? "green" : r >= 34 ? "yellow" : "red");
const FILL = { green: "#a3e635", yellow: "#fbbf24", red: "#fb7185", none: "#3f3f46" } as const;
const TEXT = { green: "text-lime-400", yellow: "text-amber-400", red: "text-rose-400", none: "text-zinc-400" } as const;
const STRAIN = "#38bdf8";
const SLEEP = "#a78bfa";

const W = 320;
const H = 96;
const PAD = 4;
const GUTTER = 26; // room on the right for the guide labels

/** Average of the last 7 days that have a value (needs at least 3). */
function rolling(vals: (number | null)[]) {
  return vals.map((_, i) => {
    const w = vals.slice(Math.max(0, i - 6), i + 1).filter((v): v is number => v != null);
    return w.length >= 3 ? w.reduce((a, b) => a + b, 0) / w.length : null;
  });
}

function mean(vals: (number | null)[]) {
  const v = vals.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** Recovery, strain and sleep on the same dates. Tap any day to see its numbers and the sessions behind the strain. */
export default function RecoveryCharts({ days }: { days: DayInfo[] }) {
  const lastWithData = days.findLast((d) => d.recovery != null || d.strain != null || d.sleep != null) ?? days[days.length - 1];
  const [sel, setSel] = useState(lastWithData.day);
  const d = days.find((x) => x.day === sel) ?? lastWithData;
  const z = zone(d.recovery);

  const avgR = mean(days.map((x) => x.recovery));
  const avgS = mean(days.map((x) => x.strain));
  const avgSl = mean(days.map((x) => x.sleep));
  const maxSleep = Math.max(9 * 3600, ...days.map((x) => x.sleep ?? 0));

  return (
    <div className="space-y-3">
      <section className="card">
        <p className="label">{label(d.day, { weekday: "long", day: "numeric", month: "short" })}</p>
        <div className="mt-1 grid grid-cols-3 gap-2">
          <Fig value={d.recovery != null ? `${Math.round(d.recovery)}%` : "–"} sub="recovery" cls={TEXT[z]} />
          <Fig value={d.sleep != null ? duration(d.sleep) : "–"} sub={`sleep${d.sleepPerf != null ? ` · ${Math.round(d.sleepPerf)}%` : ""}`} />
          <Fig value={d.strain != null ? d.strain.toFixed(1) : "–"} sub="day strain" cls="text-sky-400" />
        </div>
        {d.sessions.length > 0 ? (
          <ul className="mt-3 space-y-1.5 border-t border-white/5 pt-3">
            {d.sessions.map((s, i) => (
              <li key={i} className="flex items-center gap-2.5 text-sm">
                <span className={`h-2 w-2 shrink-0 rounded-full ${kindInfo(s.kind as never).dot}`} />
                <span className="min-w-0 flex-1 truncate text-zinc-200">{s.name}</span>
                <span className="shrink-0 tabular-nums text-sky-400">{s.strain != null ? `Strain ${s.strain.toFixed(1)}` : <span className="text-zinc-600">no WHOOP match</span>}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 border-t border-white/5 pt-3 text-sm text-zinc-500">No sessions logged this day.</p>
        )}
      </section>

      <Chart
        title="Recovery"
        avg={avgR != null ? `avg ${Math.round(avgR)}%` : ""}
        days={days}
        sel={d.day}
        onSel={setSel}
        max={100}
        value={(x) => x.recovery}
        color={(x) => FILL[zone(x.recovery)]}
        guides={[33, 67]}
        fmtGuide={(g) => `${g}%`}
      />
      <Chart
        title="Strain"
        avg={avgS != null ? `avg ${avgS.toFixed(1)}` : ""}
        days={days}
        sel={d.day}
        onSel={setSel}
        max={21}
        value={(x) => x.strain}
        color={() => STRAIN}
        guides={[10, 14, 18]}
        fmtGuide={(g) => String(g)}
        marks={(x) => x.sessions.length > 0}
        note="Dots: days you trained."
      />
      <Chart
        title="Sleep"
        avg={avgSl != null ? `avg ${duration(avgSl)}` : ""}
        days={days}
        sel={d.day}
        onSel={setSel}
        max={maxSleep}
        value={(x) => x.sleep}
        color={() => SLEEP}
        guides={[7 * 3600, 8 * 3600]}
        fmtGuide={(g) => `${g / 3600}h`}
      />
    </div>
  );
}

function Fig({ value, sub, cls = "" }: { value: string; sub: string; cls?: string }) {
  return (
    <div>
      <p className={`text-2xl font-bold tabular-nums ${cls}`}>{value}</p>
      <p className="text-xs text-zinc-400">{sub}</p>
    </div>
  );
}

function Chart({
  title,
  avg,
  days,
  sel,
  onSel,
  max,
  value,
  color,
  guides,
  fmtGuide,
  marks,
  note,
}: {
  title: string;
  avg: string;
  days: DayInfo[];
  sel: string;
  onSel: (d: string) => void;
  max: number;
  value: (d: DayInfo) => number | null;
  color: (d: DayInfo) => string;
  guides: number[];
  fmtGuide: (g: number) => string;
  marks?: (d: DayInfo) => boolean;
  note?: string;
}) {
  const n = days.length;
  const slot = (W - PAD - GUTTER) / n;
  const bw = Math.max(1, slot * (n > 60 ? 0.8 : 0.7));
  const top = marks ? 8 : 2;
  const y = (v: number) => H - ((v / max) * (H - top));
  const avgLine = rolling(days.map(value));
  const pts = avgLine.map((v, i) => (v == null ? null : `${(PAD + slot * (i + 0.5)).toFixed(1)},${y(v).toFixed(1)}`));
  const segs: string[][] = [];
  pts.forEach((p, i) => {
    if (!p) return;
    if (i === 0 || !pts[i - 1]) segs.push([p]);
    else segs[segs.length - 1].push(p);
  });

  function pick(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((((e.clientX - r.left) / r.width) * W - PAD) / slot);
    const d = days[Math.max(0, Math.min(n - 1, i))];
    if (d) onSel(d.day);
  }

  return (
    <section className="card">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="label">{title}</h2>
        <span className="text-xs tabular-nums text-zinc-400">{avg}</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-28 w-full touch-pan-y select-none overflow-visible"
        onPointerDown={pick}
        onPointerMove={(e) => e.buttons && pick(e)}
      >
        {guides.map((g) => (
          <g key={g}>
            <line x1={PAD} x2={W - GUTTER} y1={y(g)} y2={y(g)} stroke="#3f3f46" strokeDasharray="3 4" />
            <text x={W} y={y(g) + 3} textAnchor="end" fontSize="9" fill="#71717a">
              {fmtGuide(g)}
            </text>
          </g>
        ))}
        {days.map((d, i) => {
          const v = value(d);
          const x = PAD + slot * i + (slot - bw) / 2;
          const on = d.day === sel;
          return (
            <g key={d.day}>
              {on && <rect x={PAD + slot * i} y={0} width={slot} height={H} fill="#ffffff" opacity={0.08} rx={1.5} />}
              {v != null && <rect x={x} y={y(v)} width={bw} height={Math.max(1, H - y(v))} rx={Math.min(2, bw / 2)} fill={color(d)} opacity={on ? 1 : 0.75} />}
              {marks?.(d) && <circle cx={PAD + slot * (i + 0.5)} cy={3} r={Math.min(2, slot / 2.5)} fill="#e4e4e7" />}
            </g>
          );
        })}
        {segs.map((s, i) => (
          <polyline key={i} points={s.join(" ")} fill="none" stroke="#fafafa" strokeWidth="1.5" strokeOpacity="0.7" strokeLinejoin="round" />
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-zinc-500">
        <span>{label(days[0].day, { day: "numeric", month: "short" })}</span>
        {note && <span>{note}</span>}
        <span>{label(days[n - 1].day, { day: "numeric", month: "short" })}</span>
      </div>
    </section>
  );
}
