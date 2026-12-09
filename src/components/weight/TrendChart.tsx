import { diffDays, label } from "@/lib/dates";

type P = { day: string; v: number | null; trend: number | null };

/** Scale readings as dots with the smoothed trend as a line, spaced by date. */
export default function TrendChart({ points, unit, decimals = 1, domain }: { points: P[]; unit: string; decimals?: number; domain?: [string, string] }) {
  const W = 320;
  const H = 150;
  const PAD = 14;
  const pts = points.filter((p) => p.v != null || p.trend != null);
  if (pts.length < 2) return <p className="py-6 text-center text-sm text-zinc-500">A couple more weigh-ins and a chart appears here.</p>;
  const vals = pts.flatMap((p) => [p.v, p.trend]).filter((v): v is number => v != null);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  // With a domain, the x axis spans those dates so charts stacked on the page line up.
  const [d0, d1] = domain ?? [pts[0].day, pts[pts.length - 1].day];
  const days = Math.max(1, diffDays(d0, d1));
  const x = (d: string) => PAD + (diffDays(d0, d) / days) * (W - 2 * PAD);
  const y = (v: number) => H - PAD - ((v - lo) / span) * (H - 2 * PAD);
  const line = pts.filter((p) => p.trend != null).map((p) => `${x(p.day).toFixed(1)},${y(p.trend!).toFixed(1)}`).join(" ");
  const fmt = (v: number) => `${v.toFixed(decimals)}${unit}`;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-40 w-full overflow-visible">
        <line x1={PAD} x2={W - PAD} y1={PAD} y2={PAD} stroke="#3f3f46" strokeDasharray="3 4" />
        <line x1={PAD} x2={W - PAD} y1={H - PAD} y2={H - PAD} stroke="#3f3f46" strokeDasharray="3 4" />
        {pts.map((p) => (p.v != null ? <circle key={p.day} cx={x(p.day)} cy={y(p.v)} r="2.5" fill="#71717a" /> : null))}
        <polyline points={line} fill="none" stroke="#a3e635" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <text x={W - PAD} y={PAD - 4} textAnchor="end" fontSize="10" fill="#a1a1aa">{fmt(hi)}</text>
        <text x={W - PAD} y={H - 2} textAnchor="end" fontSize="10" fill="#a1a1aa">{fmt(lo)}</text>
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-zinc-500">
        <span>{label(d0, { day: "numeric", month: "short", year: "2-digit" })}</span>
        <span>{label(d1, { day: "numeric", month: "short", year: "2-digit" })}</span>
      </div>
    </div>
  );
}
