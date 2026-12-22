"use client";

import Link from "@/components/AppLink";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Home", icon: "M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  { href: "/schedule", label: "Schedule", icon: "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" },
  { href: "/strength", label: "Block", icon: "M6.5 7v10M3.5 9.5v5M17.5 7v10M20.5 9.5v5M6.5 12h11" },
  { href: "/trends", label: "Trends", icon: "M4 4v16h16M8 15l3.5-4 3 3L20 7" },
  { href: "/settings", label: "Settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a7.9 7.9 0 0 0 .1-3l2-1.6-2-3.4-2.4 1a8 8 0 0 0-2.6-1.5L14 4h-4l-.5 2.5A8 8 0 0 0 7 8L4.5 7l-2 3.4 2 1.6a7.9 7.9 0 0 0 0 3l-2 1.6 2 3.4 2.4-1a8 8 0 0 0 2.6 1.5L10 22h4l.5-2.5A8 8 0 0 0 17 18l2.4 1 2-3.4z" },
];

// On a big screen the tabs are a sidebar, with the week planner as its own tab (on a phone the
// planner opens from the Schedule and Block tabs).
const SIDE = [TABS[0], TABS[1], { href: "/plan", label: "Plan", icon: "M4 6h16M4 12h10M4 18h7M17 15l2 2 4-4" }, ...TABS.slice(2)];

export default function Nav() {
  const path = usePathname();
  return (
    <>
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-56 flex-col border-r border-white/5 bg-zinc-950 px-3 py-6 lg:flex">
      <p className="mb-6 px-3 text-lg font-bold tracking-tight">Training</p>
      {SIDE.map((t) => {
        const active = t.href === "/" ? path === "/" : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`mb-1 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${active ? "bg-lime-400/10 text-lime-400" : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"}`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d={t.icon} />
            </svg>
            {t.label}
          </Link>
        );
      })}
    </aside>
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-white/5 bg-zinc-950/90 backdrop-blur pb-[env(safe-area-inset-bottom)] lg:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-5">
        {TABS.map((t) => {
          const active = t.href === "/" ? path === "/" : path.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${active ? "text-lime-400" : "text-zinc-500"}`}
            >
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <path d={t.icon} />
              </svg>
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
    </>
  );
}
