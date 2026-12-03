"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { kindInfo } from "@/lib/sports";

export type RemainingItem = { id: number; day: string; dayLabel: string; kind: string; title: string; detail: string; href: string; missed: boolean };

/** The "Plan 3/7" tile: tap it for a quick list of what's left. */
export default function PlanTile({
  value,
  sub,
  delta,
  remaining,
  periodName,
}: {
  value: string;
  sub: string;
  delta: React.ReactNode;
  remaining: RemainingItem[];
  periodName: string;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const missed = remaining.filter((r) => r.missed);
  const upcoming = remaining.filter((r) => !r.missed);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="card text-left active:bg-zinc-800/70">
        <p className="label flex items-center justify-between">
          Plan <span className="text-zinc-500">›</span>
        </p>
        <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
        <p className="text-sm text-zinc-400">{sub}</p>
        {delta}
      </button>

      {open && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/60" onClick={() => setOpen(false)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="mx-auto max-h-[75vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-white/10 bg-zinc-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
          >
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Left {periodName}</h2>
              <button type="button" onClick={() => setOpen(false)} className="px-2 text-2xl text-zinc-500" aria-label="Close">
                ×
              </button>
            </div>
            {remaining.length === 0 ? (
              <p className="py-4 text-zinc-400">Nothing left. All done 🎉</p>
            ) : (
              <>
                {upcoming.length > 0 && <Group title="Coming up" items={upcoming} />}
                {missed.length > 0 && <Group title="Not done yet" items={missed} />}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Group({ title, items }: { title: string; items: RemainingItem[] }) {
  return (
    <div className="mt-3">
      <p className="label mb-1">{title}</p>
      <ul className="divide-y divide-white/5">
        {items.map((r) => (
          <li key={r.id}>
            <Link href={r.href} className="flex items-center gap-3 py-3 active:opacity-70">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${kindInfo(r.kind).dot}`} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{r.title}</p>
                {r.detail && <p className="truncate text-sm text-zinc-400">{r.detail}</p>}
              </div>
              <span className={`shrink-0 text-xs ${r.missed ? "text-rose-400/80" : "text-zinc-500"}`}>{r.dayLabel}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
