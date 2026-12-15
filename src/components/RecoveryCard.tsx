import Link from "@/components/AppLink";
import { duration, today } from "@/lib/dates";
import { recoveryZone, type WhoopDay } from "@/lib/whoop";

const ZONE = {
  green: { color: "#a3e635", word: "Ready to push" },
  yellow: { color: "#fbbf24", word: "Go steady" },
  red: { color: "#fb7185", word: "Take it easy" },
  none: { color: "#52525b", word: "" },
} as const;

/** Top of Home: three rings for today, sleep %, recovery % and strain so far (out of 21). Each opens its trend. */
export default function RecoveryCard({
  days,
  day = today(),
  connected,
}: {
  days: WhoopDay[];
  day?: string;
  connected: boolean;
}) {
  const t = days.find((d) => d.day === day);
  const z = ZONE[recoveryZone(t?.recovery ?? null)];
  return (
    <section className="mb-4">
      {!connected && (
        <Link
          href="/settings"
          className="mb-2 block text-center text-sm text-lime-400"
        >
          Connect WHOOP in Settings to fill these in ›
        </Link>
      )}
      <div className="grid grid-cols-3 gap-2">
        <Ring
          label="Sleep"
          value={t?.sleep_perf != null ? `${Math.round(t.sleep_perf)}%` : null}
          fraction={t?.sleep_perf != null ? t.sleep_perf / 100 : 0}
          color="#a78bfa"
          sub={t?.sleep_s != null ? duration(t.sleep_s) : ""}
        />
        <Ring
          label="Recovery"
          value={t?.recovery != null ? `${Math.round(t.recovery)}%` : null}
          fraction={t?.recovery != null ? t.recovery / 100 : 0}
          color={z.color}
          sub={z.word}
        />
        <Ring
          label="Strain"
          value={t?.strain != null ? t.strain.toFixed(1) : null}
          fraction={t?.strain != null ? t.strain / 21 : 0}
          color="#38bdf8"
          sub={t?.strain != null ? (day === today() ? "so far today" : "that day") : ""}
        />
      </div>
    </section>
  );
}

function Ring({
  label,
  value,
  fraction,
  color,
  sub,
}: {
  label: "Sleep" | "Recovery" | "Strain";
  value: string | null;
  fraction: number;
  color: string;
  sub: string;
}) {
  const R = 42;
  const C = 2 * Math.PI * R;
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <Link
      href={`/trends?m=${label.toLowerCase()}`}
      className="flex flex-col items-center rounded-2xl py-2 active:bg-white/5"
    >
      <svg viewBox="0 0 100 100" className="w-full max-w-[104px]">
        <circle
          cx="50"
          cy="50"
          r={R}
          fill="none"
          stroke="#27272a"
          strokeWidth="7"
        />
        {f > 0 && (
          <circle
            cx="50"
            cy="50"
            r={R}
            fill="none"
            stroke={color}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${C * f} ${C}`}
            transform="rotate(-90 50 50)"
          />
        )}
        <text
          x="50"
          y="50"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={value && value.length > 3 ? 21 : 24}
          fontWeight="700"
          fill={value ? "#fafafa" : "#52525b"}
        >
          {value ?? "--%"}
        </text>
      </svg>
      <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-zinc-200">
        {label} <span className="text-zinc-500">›</span>
      </p>
      <p className="h-4 text-[11px] text-zinc-500">{sub}</p>
    </Link>
  );
}
