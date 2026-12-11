/** WHOOP's heart-rate zones, as a share of max heart rate. */
const ZONES = [
  { name: "Zone 0", range: "under 50%", color: "#52525b" },
  { name: "Zone 1", range: "50–60%", color: "#7dd3fc" },
  { name: "Zone 2", range: "60–70%", color: "#38bdf8" },
  { name: "Zone 3", range: "70–80%", color: "#a3e635" },
  { name: "Zone 4", range: "80–90%", color: "#fbbf24" },
  { name: "Zone 5", range: "90–100%", color: "#fb7185" },
];

/** 2269 → "37:49", 4000 → "1:06:40". */
export function clock(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(Math.round(s % 60)).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Time in each WHOOP heart-rate zone (seconds for zones 0-5), as bars. */
export default function HrZones({ zones }: { zones: number[] | null | undefined }) {
  const z = zones ?? [];
  const total = z.reduce((t, x) => t + x, 0);
  return (
    <section className="card mb-3">
      <h2 className="label mb-3">Heart rate zones</h2>
      {total ? (
        <ul className="space-y-2.5">
          {[...ZONES.keys()].reverse().map((i) => {
            const s = z[i] ?? 0;
            const pct = (s / total) * 100;
            return (
              <li key={i} className="flex items-center gap-3 text-sm">
                <div className="w-16 shrink-0">
                  <p className="font-medium text-zinc-200">{ZONES[i].name}</p>
                  <p className="text-[11px] text-zinc-500">{ZONES[i].range}</p>
                </div>
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/5">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, background: ZONES[i].color }} />
                </div>
                <p className="w-20 shrink-0 text-right tabular-nums text-zinc-300">
                  {clock(s)} <span className="text-zinc-500">{Math.round(pct)}%</span>
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-zinc-500">No zone data from WHOOP for this one yet. It appears once WHOOP has scored the workout.</p>
      )}
      <p className="mt-3 text-[11px] text-zinc-500">
        From WHOOP. Zones are a share of your max heart rate. WHOOP doesn&apos;t share the minute-by-minute heart rate line with other apps, only these totals.
      </p>
    </section>
  );
}
