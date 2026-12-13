import Link from "@/components/AppLink";
import PerformanceChart, { PerfKey } from "@/components/weight/PerformanceChart";
import { addDays, label, today } from "@/lib/dates";
import { performance } from "@/lib/performance";
import { liftHistory, type Point } from "@/lib/progress";

/** Strength trend: the running average of Block planner lifts, then each compound lift (tap for its history). */
export default async function StrengthView({ lift }: { lift?: string }) {
  const lifts = await liftHistory();
  const open = lifts.find((l) => l.key === lift);
  if (open) {
    const first = open.points[0];
    const change = open.last.e1rm - first.e1rm;
    return (
      <>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-xl font-bold">{open.name}</h2>
          <Link href="/trends?m=strength" className="text-sm text-zinc-400">All lifts</Link>
        </div>
        <section className="mb-3 grid grid-cols-3 gap-2 text-center">
          <Fig label="Best set" value={`${open.best.weight}×${open.best.reps}`} />
          <Fig label="Est. 1RM" value={`${Math.round(open.best.e1rm)} kg`} />
          <Fig
            label="Change"
            value={open.points.length > 1 ? `${change >= 0 ? "+" : ""}${Math.round(change)} kg` : "-"}
            tone={open.points.length > 1 ? (change >= 0 ? "text-lime-400" : "text-rose-400") : ""}
          />
        </section>
        <section className="card mb-3">
          <h2 className="label mb-3">Estimated 1RM per session</h2>
          {open.points.length > 1 ? <Chart points={open.points} /> : <p className="py-6 text-center text-sm text-zinc-500">Log this lift again to see a chart.</p>}
        </section>
        <section className="card">
          <h2 className="label mb-1">History</h2>
          <ul className="divide-y divide-white/5">
            {[...open.points].reverse().map((p) => (
              <li key={p.day} className="py-2.5">
                <div className="flex items-baseline justify-between">
                  <span className="font-medium tabular-nums">{p.weight} kg × {p.reps}</span>
                  <span className="text-xs text-zinc-500">{label(p.day, { weekday: "short", day: "numeric", month: "short" })}</span>
                </div>
                <p className="truncate text-sm text-zinc-400">{p.sets}</p>
              </li>
            ))}
          </ul>
        </section>
      </>
    );
  }

  const from = addDays(today(), -182);
  const perf = (await performance(from).catch((e) => (console.error("[performance]", e), null)))?.series ?? [];
  const perfLast = perf.findLast((p) => p.strength != null);
  return (
    <>
      <section className="card mb-3">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="label">Strength, last 6 months</h2>
          <span className="text-xs text-zinc-500">change</span>
        </div>
        <PerfKey last={perfLast} only="strength" />
        <div className="mt-3">
          <PerformanceChart points={perf} domain={[from, today()]} only="strength" />
        </div>
        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          A running average of your sessions on your Block planner lifts. After 2 weeks without lifting it fades and turns dashed.
        </p>
      </section>

      <h2 className="label mb-2 mt-4">Compound lifts</h2>
      {lifts.length === 0 ? (
        <div className="card py-10 text-center text-zinc-400">Your compound lifts (squat, bench, deadlift, overhead press, weighted pull-ups, rows) appear here once you log them.</div>
      ) : (
        <ul className="space-y-2">
          {lifts.map((l) => {
            const trend = l.points.length > 1 ? l.last.e1rm - l.points[l.points.length - 2].e1rm : 0;
            return (
              <li key={l.key}>
                <Link href={`/trends?m=strength&lift=${encodeURIComponent(l.key)}`} className="card flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{l.name}</p>
                    <p className="text-sm text-zinc-400">
                      Last {l.last.weight} kg × {l.last.reps} · best est. 1RM {Math.round(l.best.e1rm)} kg
                    </p>
                  </div>
                  {l.points.length > 1 && <Spark points={l.points} />}
                  {trend !== 0 && <span className={`text-sm font-semibold ${trend > 0 ? "text-lime-400" : "text-rose-400"}`}>{trend > 0 ? "▲" : "▼"}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function Fig({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="card px-2 py-3">
      <p className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</p>
      <p className={`text-lg font-bold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

function scale(points: Point[], w: number, h: number, pad: number) {
  const vals = points.map((p) => p.e1rm);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  return points.map((p, i) => ({
    x: pad + (points.length === 1 ? (w - 2 * pad) / 2 : (i * (w - 2 * pad)) / (points.length - 1)),
    y: h - pad - ((p.e1rm - lo) / span) * (h - 2 * pad),
    p,
  }));
}

function Chart({ points }: { points: Point[] }) {
  const W = 320;
  const H = 160;
  const pts = scale(points, W, H, 16);
  const lo = Math.min(...points.map((p) => p.e1rm));
  const hi = Math.max(...points.map((p) => p.e1rm));
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full overflow-visible">
        <line x1="16" x2={W - 16} y1="16" y2="16" stroke="#3f3f46" strokeDasharray="3 4" />
        <line x1="16" x2={W - 16} y1={H - 16} y2={H - 16} stroke="#3f3f46" strokeDasharray="3 4" />
        <polyline points={pts.map((q) => `${q.x},${q.y}`).join(" ")} fill="none" stroke="#a3e635" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {pts.map((q) => (
          <g key={q.p.day}>
            <circle cx={q.x} cy={q.y} r="4" fill="#09090b" stroke="#a3e635" strokeWidth="2" />
          </g>
        ))}
        <text x={W - 16} y="11" textAnchor="end" fontSize="10" fill="#a1a1aa">{Math.round(hi)} kg</text>
        <text x={W - 16} y={H - 3} textAnchor="end" fontSize="10" fill="#a1a1aa">{Math.round(lo)} kg</text>
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-zinc-500">
        <span>{label(points[0].day, { day: "numeric", month: "short" })}</span>
        <span>{label(points[points.length - 1].day, { day: "numeric", month: "short" })}</span>
      </div>
    </div>
  );
}

function Spark({ points }: { points: Point[] }) {
  const pts = scale(points.slice(-8), 64, 28, 3);
  return (
    <svg viewBox="0 0 64 28" className="h-7 w-16 shrink-0">
      <polyline points={pts.map((q) => `${q.x},${q.y}`).join(" ")} fill="none" stroke="#a3e635" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
