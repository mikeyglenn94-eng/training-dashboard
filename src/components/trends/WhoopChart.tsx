"use client";

import { useState } from "react";
import { duration, label } from "@/lib/dates";
import { kindInfo } from "@/lib/sports";
import { PERIODS, WHOOP_METRICS, buckets, clockOf, type DayValue, type WhoopMetric } from "@/lib/trends";
import SleepStages from "./SleepStages";

export type DayDetail = {
  day: string;
  recovery: number | null;
  sleep: number | null;
  sleepPerf: number | null;
  strain: number | null;
  kcal: number | null;
  hrv: number | null;
  rhr: number | null;
  stages: { deep: number; rem: number; light: number; awake: number } | null;
  bed: number | null;
  wake: number | null;
  sessions: { name: string; kind: string; strain: number | null }[];
};

const W = 340;
const H = 180;
const LEFT = 24;
const TOP = 18;
const BOTTOM = 18;
const zoneColor = (r: number) => (r >= 67 ? "#a3e635" : r >= 34 ? "#fbbf24" : "#fb7185");

/** Daily bars with the average of each week/month drawn over them. Tap or slide to see a day. */
export default function WhoopChart({
  metric,
  period: periodId,
  points,
  details,
  today,
}: {
  metric: WhoopMetric;
  period: string;
  points: DayValue[];
  details: DayDetail[];
  today: string;
}) {
  const m = WHOOP_METRICS[metric];
  const period = PERIODS.find((p) => p.id === periodId) ?? PERIODS[1];
  const n = points.length;
  const slot = (W - LEFT) / n;
  const bw = Math.max(1, slot * (n > 60 ? 0.75 : 0.62));
  const lo = m.min ?? 0;
  const y = (v: number) => TOP + (1 - (Math.max(lo, Math.min(v, m.max)) - lo) / (m.max - lo)) * (H - TOP - BOTTOM);
  const xAt = (i: number) => LEFT + slot * i;
  const last = [...points].reverse().find((p) => p.v != null);
  const [sel, setSel] = useState<string | null>(last?.day ?? null);
  const groups = buckets(points, period, m.skipToday ? today : undefined);

  function pick(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((((e.clientX - r.left) / r.width) * W - LEFT) / slot);
    const p = points[Math.max(0, Math.min(n - 1, i))];
    if (p) setSel(p.day);
  }

  // x-axis labels: weekdays for a week, every Monday for a month, month names for 6 months.
  const xLabels = points
    .map((p, i) => ({ p, i }))
    .filter(({ p, i }) =>
      period.id === "w" ? true : period.id === "m" ? new Date(`${p.day}T12:00:00Z`).getUTCDay() === 1 : p.day.endsWith("-01") || (i === 0 && Number(p.day.slice(8)) < 8),
    );

  const d = details.find((x) => x.day === sel);

  return (
    <>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-pan-y select-none overflow-visible"
        onPointerDown={pick}
        onPointerMove={(e) => e.buttons && pick(e)}
      >
        {m.ticks.map((t) => (
          <g key={t}>
            <line x1={LEFT} x2={W} y1={y(t)} y2={y(t)} stroke="#27272a" />
            <text x={0} y={y(t) + 3} fontSize="9" fill="#71717a">
              {metric === "recovery" ? `${t}%` : metric === "sleep" ? `${t}h` : metric === "calories" ? (t ? `${t / 1000}k` : 0) : t}
            </text>
          </g>
        ))}
        {points.map((p, i) => {
          const on = p.day === sel;
          return (
            <g key={p.day}>
              {on && <rect x={xAt(i)} y={TOP - 6} width={slot} height={H - TOP - BOTTOM + 6} fill="#fff" opacity={0.08} rx={1.5} />}
              {p.v != null && (
                <rect
                  x={xAt(i) + (slot - bw) / 2}
                  y={y(p.v)}
                  width={bw}
                  height={Math.max(1, H - BOTTOM - y(p.v))}
                  rx={Math.min(2, bw / 2)}
                  fill={metric === "recovery" ? zoneColor(p.v) : m.color}
                  opacity={on ? 1 : 0.55}
                />
              )}
            </g>
          );
        })}
        {groups.map(
          (g, k) =>
            g.avg != null && (
              <g key={k}>
                <line x1={xAt(g.from) + 1} x2={xAt(g.to + 1) - 1} y1={y(g.avg)} y2={y(g.avg)} stroke="#fafafa" strokeWidth="2" strokeLinecap="round" />
                {(g.to - g.from + 1) * slot >= 30 && (
                  <text x={xAt(g.from) + 2} y={y(g.avg) - 5} fontSize="10" fontWeight="700" fill="#fafafa">
                    {m.fmt(g.avg)}
                  </text>
                )}
              </g>
            ),
        )}
        {xLabels.map(({ p, i }) => (
          <text key={p.day} x={xAt(i) + slot / 2} y={H - 3} fontSize="9" fill="#71717a" textAnchor={period.id === "w" ? "middle" : "start"}>
            {period.id === "w"
              ? label(p.day, { weekday: "narrow" })
              : period.id === "m"
                ? label(p.day, { day: "numeric", month: "short" })
                : label(p.day, { month: "short" })}
          </text>
        ))}
      </svg>

      {d && (
        <div className="mt-3 rounded-2xl bg-white/5 p-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            {label(d.day, { weekday: "long", day: "numeric", month: "short" })}
          </p>
          {/* Calories are the whole day's burn: only shown on the Strain and Calories views, so they aren't read as calories burned asleep. */}
          <div className={`mt-1.5 grid ${metric === "strain" || metric === "calories" ? "grid-cols-4" : "grid-cols-3"} gap-2 text-sm`}>
            <Stat name="Recovery" value={d.recovery != null ? `${Math.round(d.recovery)}%` : "–"} color={d.recovery != null ? zoneColor(d.recovery) : undefined} />
            <Stat name="Sleep" value={d.sleep != null ? duration(d.sleep) : "–"} />
            <Stat name="Strain" value={d.strain != null ? d.strain.toFixed(1) : "–"} color="#38bdf8" />
            {(metric === "strain" || metric === "calories") && (
              <Stat name="Calories" value={d.kcal != null ? Math.round(d.kcal).toLocaleString("en-GB") : "–"} color="#fb923c" />
            )}
          </div>
          {(metric === "recovery" || metric === "hrv" || metric === "rhr") && (
            <div className="mt-2 grid grid-cols-4 gap-2 border-t border-white/5 pt-2.5 text-sm">
              <Stat name="HRV" value={d.hrv != null ? `${Math.round(d.hrv)} ms` : "–"} color="#2dd4bf" />
              <Stat name="Resting HR" value={d.rhr != null ? `${Math.round(d.rhr)} bpm` : "–"} color="#f472b6" />
            </div>
          )}
          {metric === "sleep" && d.stages && (
            <div className="mt-2.5 border-t border-white/5 pt-2.5">
              {d.bed != null && d.wake != null && (
                <p className="mb-2 text-sm text-zinc-300">
                  Asleep {clockOf(d.bed)} → awake {clockOf(d.wake)}
                </p>
              )}
              <SleepStages stages={d.stages} />
            </div>
          )}
          {d.sessions.length > 0 && (
            <ul className="mt-2.5 space-y-1 border-t border-white/5 pt-2.5">
              {d.sessions.map((s, i) => (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${kindInfo(s.kind as never).dot}`} />
                  <span className="min-w-0 flex-1 truncate text-zinc-200">{s.name}</span>
                  <span className="shrink-0 tabular-nums text-sky-400">{s.strain != null ? s.strain.toFixed(1) : <span className="text-zinc-600">no match</span>}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}

function Stat({ name, value, color }: { name: string; value: string; color?: string }) {
  return (
    <div>
      <p className="text-lg font-bold tabular-nums" style={color ? { color } : undefined}>
        {value}
      </p>
      <p className="text-[11px] text-zinc-500">{name}</p>
    </div>
  );
}
