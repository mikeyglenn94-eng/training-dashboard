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
  wide,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  help?: HelpKey;
  /** Use the whole width on a big screen (the planner); other pages keep a readable width. */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      {/* On a big screen the tabs are a sidebar (Nav), so the page sits to its right. */}
      <main className="flex-1 px-4 pb-28 pt-5 lg:ml-56 lg:px-8 lg:pb-12 lg:pt-8">
        <div className={wide ? "lg:mx-auto lg:max-w-[1600px]" : "lg:mx-auto lg:max-w-5xl"}>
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
        </div>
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
