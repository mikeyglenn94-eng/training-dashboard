"use client";

import { useEffect, useState } from "react";

/** A home-screen stat tile that opens a sheet from the bottom with more detail. */
export default function SheetTile({
  label,
  value,
  sub,
  delta,
  title,
  children,
}: {
  label: string;
  value: string;
  sub: string;
  delta: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="card text-left active:bg-zinc-800/70">
        <p className="label flex items-center justify-between">
          {label} <span className="text-zinc-500">›</span>
        </p>
        <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
        <p className="text-sm text-zinc-400">{sub}</p>
        {delta}
      </button>

      {open && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/60 lg:items-center lg:justify-center" onClick={() => setOpen(false)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="mx-auto max-h-[75vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-white/10 bg-zinc-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:rounded-3xl lg:border"
          >
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{title}</h2>
              <button type="button" onClick={() => setOpen(false)} className="px-2 text-2xl text-zinc-500" aria-label="Close">
                ×
              </button>
            </div>
            {children}
          </div>
        </div>
      )}
    </>
  );
}
