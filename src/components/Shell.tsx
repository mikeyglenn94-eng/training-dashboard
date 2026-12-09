import { Suspense } from "react";
import Nav from "./Nav";
import CoachBubble from "./CoachChat";
import Help, { type HelpKey } from "./Help";
import { coachReady } from "@/lib/coach";

export default function Shell({
  title,
  subtitle,
  action,
  help,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  help?: HelpKey;
  children: React.ReactNode;
}) {
  return (
    <>
      <main className="flex-1 px-4 pb-28 pt-5">
        <header className="mb-5 flex items-end justify-between gap-3">
          <div>
            {subtitle && <p className="text-sm text-zinc-400">{subtitle}</p>}
            <div className="flex items-center gap-2.5">
              <h1 className="text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
              {help && <Help topic={help} />}
            </div>
          </div>
          {action}
        </header>
        {children}
      </main>
      <Nav />
      {coachReady() && (
        <Suspense fallback={null}>
          <CoachBubble />
        </Suspense>
      )}
    </>
  );
}
