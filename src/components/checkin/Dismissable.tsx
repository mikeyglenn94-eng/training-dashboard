"use client";

import { useSyncExternalStore, useState } from "react";

/** Hides its card once × is tapped, remembered on this phone (per `id`). */
export default function Dismissable({ id, label = "Hide this check-in", children }: { id: string; label?: string; children: React.ReactNode }) {
  const key = `checkin-hidden:v2:${id}`;
  const stored = useSyncExternalStore(
    () => () => {},
    () => localStorage.getItem(key) === "1",
    () => false,
  );
  const [hidden, setHidden] = useState(false);
  if (stored || hidden) return null;
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          try { localStorage.setItem(key, "1"); } catch {}
          setHidden(true);
        }}
        className="absolute right-3 top-3 z-[1] px-1 text-xl leading-none text-zinc-500 active:text-zinc-200"
        aria-label={label}
      >
        ×
      </button>
      {children}
    </div>
  );
}
