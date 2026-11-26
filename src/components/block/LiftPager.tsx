"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef } from "react";

/** ‹ › between lifts, and a left/right swipe on this area does the same. */
export default function LiftPager({
  prev,
  next,
  pos,
  children,
}: {
  prev: { href: string; name: string } | null;
  next: { href: string; name: string } | null;
  pos: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const st = useRef<{ x: number; y: number } | null>(null);
  return (
    <div
      className="touch-pan-y"
      onTouchStart={(e) => { st.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchEnd={(e) => {
        const s = st.current;
        st.current = null;
        if (!s) return;
        const dx = e.changedTouches[0].clientX - s.x;
        const dy = e.changedTouches[0].clientY - s.y;
        if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        if (dx < 0 && next) router.push(next.href);
        if (dx > 0 && prev) router.push(prev.href);
      }}
    >
      <div className="mb-3 flex items-center justify-between gap-2 text-sm">
        {prev ? (
          <Link href={prev.href} className="min-w-0 truncate text-zinc-400" aria-label={`Previous lift: ${prev.name}`}>‹ {prev.name}</Link>
        ) : <span />}
        <span className="shrink-0 text-xs text-zinc-500">{pos}</span>
        {next ? (
          <Link href={next.href} className="min-w-0 truncate text-right text-zinc-400" aria-label={`Next lift: ${next.name}`}>{next.name} ›</Link>
        ) : <span />}
      </div>
      {children}
    </div>
  );
}
