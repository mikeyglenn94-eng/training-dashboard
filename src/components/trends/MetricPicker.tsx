"use client";

import { useRouter } from "next/navigation";
import { METRICS, type MetricId } from "@/lib/trends";

/** The big selector at the top of Trends (a native list, so it's easy on a phone). */
export default function MetricPicker({ value }: { value: MetricId }) {
  const router = useRouter();
  return (
    <label className="relative mb-4 block">
      <span className="sr-only">Show</span>
      <select
        value={value}
        onChange={(e) => router.push(`/trends?m=${e.target.value}`)}
        className="w-full appearance-none rounded-2xl bg-zinc-800/80 px-5 py-4 text-base font-semibold uppercase tracking-wider text-zinc-50 outline-none"
      >
        {METRICS.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
      <svg viewBox="0 0 24 24" className="pointer-events-none absolute right-5 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-300" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </label>
  );
}
