"use client";

import { useEffect, useState } from "react";

/**
 * The "?" next to each screen's title: a short how-to sheet. It opens by itself the first time
 * someone visits that screen (remembered on the phone in localStorage), then only when tapped.
 */
type Topic = { title: string; intro: string; parts: { h: string; items: string[] }[] };

export const HELP = {
  home: {
    title: "Home",
    intro: "Your week (or month) at a glance.",
    parts: [
      {
        h: "What's here",
        items: [
          "Switch between This week and This month at the top.",
          "Each tile shows where you are now, with last week's (or month's) full total underneath to compare.",
          "Running km is measured against your weekly target from Settings, or the km in your planned runs.",
          "Recovery (once WHOOP is connected): this morning's recovery, last night's sleep and yesterday's strain. Tap it to look back.",
        ],
      },
      {
        h: "Tap to see more",
        items: [
          "Plan: what's still to come and what you haven't done yet. Tap a row to open that session.",
          "Cardio time: your minutes split by type (run, ride, workout) and each session.",
        ],
      },
    ],
  },
  schedule: {
    title: "Schedule",
    intro: "Your training plan by day, week or month. Ticks show what's done.",
    parts: [
      {
        h: "Reading it",
        items: [
          "Green tick: done (80% or more). Orange: partly done, with the %. Red cross: the day passed and it wasn't done.",
          "Use All / Running / Lifting to show only one kind.",
          "Tap a session to open it: lifting sessions open the logger, runs open your paces.",
        ],
      },
      {
        h: "Changing the plan",
        items: [
          "Tap + on a day to add a session.",
          "Press and hold a session, then drag it to another day.",
          "Select lets you tick sessions (or a whole day) to Copy or Delete them.",
          "After copying, Paste on a day, or Paste week here to copy a full week onto the same weekdays.",
        ],
      },
    ],
  },
  session: {
    title: "Logging a lifting session",
    intro: "Each line of the plan becomes an exercise with set rows. Fill in kg and reps as you go.",
    parts: [
      {
        h: "Logging",
        items: [
          "It saves by itself a moment after every change, even without signal (it catches up later).",
          "Autofill copies your last weight into the empty sets below and fills the planned reps.",
          "Last time shows what you did before. Same again fills it straight in.",
          "Use plan fills the sets from your Block planner for this week.",
          "+ Note adds a note to an exercise. Next time you'll see it under Last time.",
        ],
      },
      {
        h: "Changing it",
        items: [
          "Drag the ⠿ handle to change the order of exercises. The new order is kept.",
          "Tap Link between two exercises to make a superset (A1, A2). Link a third for a circuit. Tap Linked to split them again.",
          "Drop an exercise inside a superset to add it; drag it out to take it out. Superset lines in your plan come linked already.",
          "+ Add exercise for anything extra.",
          "Remove an exercise you're skipping and it won't come back.",
          "Done takes you back.",
        ],
      },
    ],
  },
  run: {
    title: "Run",
    intro: "Your Strava run for that day, compared with the plan.",
    parts: [
      {
        h: "Reading it",
        items: [
          "Each lap is matched to the nearest target pace written in the plan.",
          "Green: within 5 seconds per km. Amber: within 12 seconds.",
          "No laps? Use auto-lap or a structured workout on your watch next time.",
        ],
      },
    ],
  },
  block: {
    title: "Block planner",
    intro: "Plan your main lifts week by week for the block, then see how each week actually went.",
    parts: [
      {
        h: "Setting up a block",
        items: [
          "Tap Block (top right) to name it, set the start Monday and how many weeks it runs.",
          "Each main lift has its own card. + Add lift for another; tap a lift's name to rename, move or remove it.",
          "When a block ends, Block → Start next block makes a fresh one with the same lifts.",
        ],
      },
      {
        h: "Filling in the weeks",
        items: [
          "Tap a week (or Edit) and boxes open for every week of that lift.",
          "Scheme: how the sets go, e.g. 5x5, 4/5/6/8 or 10/8/6/4.",
          "Target kg: one weight (100) or one per set (80/90/100/110).",
          "Enter jumps to the next box. ↓ copies that week to all the weeks after it.",
          "It saves as you go. Tap Done when finished.",
        ],
      },
      {
        h: "Seeing how it went",
        items: [
          "Each week shows every target set (reps × kg) and, underneath, what you logged.",
          "Green: hit the target. Amber: within 5%. Red: short.",
          "This week is highlighted.",
          "When you log a session, matching lifts show this week's plan with a Use plan button.",
        ],
      },
    ],
  },
  progress: {
    title: "Progress",
    intro: "Where your running and lifting are heading, and your goals.",
    parts: [
      {
        h: "What's here",
        items: [
          "Goals: write up to two. The Coach's review is written around them.",
          "Coach's review: tap to get a written look at your last 4 weeks.",
          "Race estimates: 5K, 10K and half marathon times worked out from your best run of 3 km+ in the last 8 weeks. Training runs make them a little cautious.",
          "Compound lifts: tap one to see your estimated one-rep max over time.",
        ],
      },
    ],
  },
  weight: {
    title: "Weight",
    intro: "Your scale readings and how they line up with your performance.",
    parts: [
      {
        h: "Weight and body fat",
        items: [
          "Dots are scale readings. The line is the trend, which smooths out day-to-day water and food swings.",
          "Pick 3M, 6M, 1Y or All to change the range.",
        ],
      },
      {
        h: "Performance",
        items: [
          "Strength: a running average of every session on your Block planner lifts (the estimated max of your best sets), as a % change from the start of the range.",
          "Running: how fast you run for your heart rate, averaged over your runs. Easy and recovery runs are left out (going by the plan or the run's name).",
          "Good sessions pull a line up, weaker ones pull it down, so one off day doesn't swing it much.",
          "Time off counts: after 2 weeks without lifting (or running) the line starts fading, and turns dashed until you train again.",
          "Read across: did your strength or running go up while your weight went up or down?",
        ],
      },
    ],
  },
  recovery: {
    title: "Recovery",
    intro: "Your WHOOP recovery, strain and sleep over time, with the sessions behind the strain.",
    parts: [
      {
        h: "Reading it",
        items: [
          "Recovery: green 67%+ ready to push, yellow go steady, red take it easy.",
          "Strain: how hard the whole day was, 0 to 21. Dots above the bars are days you trained.",
          "The white line on each chart is your 7-day average.",
          "Tap or slide along any chart to pick a day. The card at the top shows that day and each session's own strain.",
          "Pick 2W, 1M, 3M or 6M to look further back.",
        ],
      },
    ],
  },
  settings: {
    title: "Settings",
    intro: "Connections and targets.",
    parts: [
      {
        h: "What's here",
        items: [
          "Strava: connect once and your runs come in by themselves. Check for new activities pulls them now.",
          "WHOOP: follow the steps once to make your own WHOOP app, paste its two keys, then Connect. Recovery, sleep and strain come in every day, and each session gets its strain.",
          "Weekly running target: the km goal on the Home screen.",
        ],
      },
    ],
  },
} satisfies Record<string, Topic>;

export type HelpKey = keyof typeof HELP;

export default function Help({ topic }: { topic: HelpKey }) {
  const t: Topic = HELP[topic];
  const [open, setOpen] = useState(false);
  const seenKey = `help-seen-${topic}`;

  // First visit: open after a short beat, once the screen has drawn behind it.
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (!localStorage.getItem(seenKey)) setOpen(true);
      } catch {}
    }, 400);
    return () => clearTimeout(t);
  }, [seenKey]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function close() {
    setOpen(false);
    try {
      localStorage.setItem(seenKey, "1");
    } catch {}
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`How to use ${t.title}`}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-sm font-semibold text-zinc-400 active:bg-white/10"
      >
        ?
      </button>
      {open && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/60" onClick={close}>
          <div
            role="dialog"
            aria-label={t.title}
            onClick={(e) => e.stopPropagation()}
            className="mx-auto max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-white/10 bg-zinc-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
          >
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{t.title}</h2>
              <button type="button" onClick={close} className="px-2 text-2xl text-zinc-500" aria-label="Close">
                ×
              </button>
            </div>
            <p className="text-[15px] text-zinc-300">{t.intro}</p>
            {t.parts.map((p) => (
              <section key={p.h} className="mt-4">
                <h3 className="mb-1.5 text-sm font-semibold text-lime-400">{p.h}</h3>
                <ul className="space-y-1.5 text-[15px] leading-snug text-zinc-300">
                  {p.items.map((i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-zinc-600">•</span>
                      <span>{i}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <button type="button" onClick={close} className="btn-primary mt-5 w-full">
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
