import Link from "@/components/AppLink";

export const VIEWS = ["day", "week", "month", "where"] as const;
export type ScheduleView = (typeof VIEWS)[number];

const href = (v: string, d: string) => `/schedule?view=${v}&date=${d}`;

/** Day / Week / Month / Where switch with ‹ Today › for the Schedule. */
export default function ViewSwitch({ view, date, today, prev, next }: { view: ScheduleView; date: string; today: string; prev: string; next: string }) {
  return (
    <div className="mb-4 flex items-center gap-2">
      <div className="flex rounded-xl bg-zinc-900 p-1">
        {VIEWS.map((v) => (
          <Link
            key={v}
            href={href(v, date)}
            className={`rounded-lg px-2.5 py-1.5 text-sm font-medium capitalize sm:px-3 ${view === v ? "bg-zinc-700 text-white" : "text-zinc-400"}`}
          >
            {v}
          </Link>
        ))}
      </div>
      <div className="ml-auto flex items-center gap-1">
        <Link href={href(view, prev)} className="btn-ghost h-9 w-8 p-0" aria-label="Previous">‹</Link>
        <Link href={href(view, today)} className="btn-ghost h-9 px-2 text-sm">Today</Link>
        <Link href={href(view, next)} className="btn-ghost h-9 w-8 p-0" aria-label="Next">›</Link>
      </div>
    </div>
  );
}
