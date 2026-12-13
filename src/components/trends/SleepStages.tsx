import { duration } from "@/lib/dates";

export const STAGES = [
  { key: "deep", name: "Deep", color: "#6d28d9" },
  { key: "rem", name: "REM", color: "#a855f7" },
  { key: "light", name: "Light", color: "#c4b5fd" },
  { key: "awake", name: "Awake", color: "#52525b" },
] as const;

/** A night split into deep, REM, light and awake: one bar plus time and share of each. */
export default function SleepStages({ stages }: { stages: Record<(typeof STAGES)[number]["key"], number> }) {
  const total = STAGES.reduce((t, s) => t + stages[s.key], 0);
  if (!total) return null;
  return (
    <>
      <div className="mb-2.5 flex h-3 gap-0.5 overflow-hidden rounded-full">
        {STAGES.filter((s) => stages[s.key] > 0).map((s) => (
          <div key={s.key} style={{ flexGrow: stages[s.key], background: s.color }} />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
        {STAGES.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
            <span className="text-zinc-300">{s.name}</span>
            <span className="ml-auto whitespace-nowrap font-semibold tabular-nums">{duration(Math.round(stages[s.key]))}</span>
            <span className="w-8 text-right text-xs tabular-nums text-zinc-500">{Math.round((stages[s.key] / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </>
  );
}
