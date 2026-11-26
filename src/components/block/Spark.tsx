export default function Spark({ values, w = 64, h = 28 }: { values: number[]; w?: number; h?: number }) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${3 + (i * (w - 6)) / Math.max(1, values.length - 1)},${h - 3 - ((v - lo) / span) * (h - 6)}`);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-7 w-16 shrink-0" aria-hidden>
      <polyline points={pts.join(" ")} fill="none" stroke="#a3e635" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
