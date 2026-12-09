import { diffDays, label } from "@/lib/dates";
import type { PerfPoint } from "@/lib/performance";

const COLORS = { strength: "#38bdf8", running: "#fb923c" } as const;
type Key = keyof typeof COLORS;

export const pct = (n: number) => `${n > 0.05 ? "+" : n < -0.05 ? "−" : "±"}${Math.abs(n).toFixed(1)}%`;

/**
 * Strength and running as % change over the same dates as the weight chart above it.
 * Solid while recent training backs the number, dashed while it's fading from time off.
 */
export default function PerformanceChart({ points, domain, only }: { points: PerfPoint[]; domain: [string, string]; only?: Key }) {
  const keys = only ? [only] : (Object.keys(COLORS) as Key[]);
  const W = 320;
  const H = 150;
  const PAD = 14;
  const vals = points.flatMap((p) => keys.map((k) => p[k])).filter((v): v is number => v != null);
  if (!vals.length)
    return (
      <p className="py-6 text-center text-sm text-zinc-500">
        {only === "strength"
          ? "After 3 sessions on a Block lift, your strength shows up here."
          : only === "running"
            ? "After 3 runs with heart rate (not easy runs), your running fitness shows up here."
            : "After 3 sessions on a Block lift, or 3 runs with heart rate, your performance shows up here."}
      </p>
    );
  // Always include 0 and at least ±2% so small wobbles don't look dramatic.
  const lo = Math.min(-2, ...vals);
  const hi = Math.max(2, ...vals);
  const [d0, d1] = domain;
  const days = Math.max(1, diffDays(d0, d1));
  const x = (d: string) => PAD + (diffDays(d0, d) / days) * (W - 2 * PAD);
  const y = (v: number) => H - PAD - ((v - lo) / (hi - lo)) * (H - 2 * PAD);

  /** Runs of points that share a fading state, each drawn as one polyline (touching the next run so there are no gaps). */
  function segments(k: Key) {
    const fade = (p: PerfPoint) => (k === "strength" ? p.strengthFading : p.runningFading);
    const segs: { fading: boolean; pts: string[] }[] = [];
    let prev: string | null = null;
    for (const p of points) {
      const v = p[k];
      if (v == null) {
        prev = null;
        continue;
      }
      const xy = `${x(p.day).toFixed(1)},${y(v).toFixed(1)}`;
      const last = segs[segs.length - 1];
      if (prev && last && last.fading === fade(p)) last.pts.push(xy);
      else segs.push({ fading: fade(p), pts: prev ? [prev, xy] : [xy] });
      prev = xy;
    }
    return segs;
  }

  const ticks = [hi, 0, lo].filter((t, i, a) => a.indexOf(t) === i);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-40 w-full overflow-visible">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD} x2={W - PAD} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#52525b" : "#3f3f46"} strokeDasharray={t === 0 ? undefined : "3 4"} />
            <text x={W - PAD} y={y(t) - 4} textAnchor="end" fontSize="10" fill="#a1a1aa">
              {t === 0 ? "0%" : pct(t)}
            </text>
          </g>
        ))}
        {keys.map((k) =>
          segments(k).map((s, i) => (
            <polyline
              key={`${k}${i}`}
              points={s.pts.join(" ")}
              fill="none"
              stroke={COLORS[k]}
              strokeWidth="2.5"
              strokeDasharray={s.fading ? "4 4" : undefined}
              strokeOpacity={s.fading ? 0.75 : 1}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )),
        )}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-zinc-500">
        <span>{label(d0, { day: "numeric", month: "short", year: "2-digit" })}</span>
        <span>{label(d1, { day: "numeric", month: "short", year: "2-digit" })}</span>
      </div>
    </div>
  );
}

/** The small coloured key with each line's latest change. */
export function PerfKey({ last, only }: { last: PerfPoint | undefined; only?: Key }) {
  const item = (k: Key, name: string, v: number | null | undefined, fading: boolean) => (
    <span className="flex items-center gap-1.5">
      <span className="h-0.5 w-4 rounded" style={{ background: COLORS[k] }} />
      <span className="text-zinc-300">{name}</span>
      <span className="font-semibold tabular-nums text-zinc-100">{v == null ? "–" : pct(v)}</span>
      {fading && <span className="text-zinc-500">fading</span>}
    </span>
  );
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {only !== "running" && item("strength", "Strength", last?.strength, !!last?.strengthFading)}
      {only !== "strength" && item("running", "Running", last?.running, !!last?.runningFading)}
    </div>
  );
}
