"use client";

import { useEffect, useState } from "react";

/**
 * The "?" next to each screen's title: a short how-to sheet, opened only when tapped
 * (Mikey didn't want it popping up by itself).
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
          "Rings at the top (once WHOOP is connected): last night's sleep, this morning's recovery and today's strain so far. Tap one to see its trend.",
          "Wednesday and Thursday: a mid-week check under the rings. Sunday (and Monday for the week just gone): a weekly wrap-up. Each has a short note from your coach, the week in numbers, what you missed and what's next. Tap × to hide it.",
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
          "Green tick: done (80% or more). Orange: partly done, with the %. Partly done still counts towards your sessions done, not missed. Red cross: the day passed and nothing was done.",
          "Use All / Running / Lifting to show only one kind.",
          "Tap a session to open it: lifting sessions open the logger, runs open your paces.",
        ],
      },
      {
        h: "Changing the plan",
        items: [
          "Tap + on a day to add a session.",
          "In Week, Add lifting from the Block puts your usual lifting sessions on their days with that week's numbers. Change those sessions at the bottom of the Block tab.",
          "Press and hold a session, then drag it to another day.",
          "On a computer, Week shows Monday to Sunday side by side with a short summary of each session. Click a day to see it in full underneath, and click a session there to open it.",
          "In Week, click Home (blue) or Third Space (pink) on a day and every one of that weekday is set, until you change it. It's the same usual week as the Where view, where you can change a single date.",
          "Select lets you tick sessions (or a whole day) to Copy or Delete them.",
          "After copying, Paste on a day, or Paste week here to copy a full week onto the same weekdays.",
        ],
      },
    ],
  },
  plan: {
    title: "Planning a week",
    intro: "Turn your block into next week's sessions, around your coach's runs.",
    parts: [
      {
        h: "Each week",
        items: [
          "The header shows which week of your block you're planning, e.g. \"Week 4 of 6\".",
          "Fill lifting from the Block drafts your sessions on their usual days. The main lift gets that week's numbers from the Block tab, and the rest stays the same.",
          "Drag sessions between days (on a phone, tap one and pick the day). Dashed ones are drafts.",
          "Tap a draft to change it. Publish puts the drafts on the calendar.",
        ],
      },
      {
        h: "Keeping on track",
        items: [
          "Worth a look flags things like heavy legs on the same day as (or the day before) a hard run, three hard days in a row, no rest day, or a big jump in running km.",
          "Repeat week (under the block) copies that week and pushes the rest of the block back a week, for when you've been ill or away.",
          "Your sessions are the sessions drafts come from. The first time, they're made from your last few weeks. Change one and every later week follows.",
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
          "Drop set: add a set, then tap its set number to mark it as a drop (tap again to undo). Drops count towards volume but not as extra sets.",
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
  workout: {
    title: "Workout",
    intro: "A workout you logged in WHOOP, with its strain and heart rate.",
    parts: [
      {
        h: "Reading it",
        items: [
          "Strain is WHOOP's score for how hard the workout was, out of 21.",
          "The zones show how long your heart rate spent at each level. Zones 4 and 5 are the hard efforts.",
          "If you planned a WOD that day, the workout takes its name and counts it as done.",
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
    title: "Trends",
    intro: "Every trend in one place. Use the selector at the top to switch between Goals & review, Running, Strength, Weight, Recovery, Strain and Sleep.",
    parts: [
      {
        h: "Goals & review",
        items: [
          "Goals: write up to two. The Coach's review is written around them.",
          "Coach's review: tap to get a written look at your last 4 weeks.",
        ],
      },
    ],
  },
  compare: {
    title: "Compare",
    intro: "Put several trends on one chart to see how they move together, e.g. strength, strain and weight.",
    parts: [
      {
        h: "Using it",
        items: [
          "Tap the names to switch lines on and off.",
          "Each line has its own scale, so you're comparing the shape: when one goes up, what does the other do?",
          "Tap or slide along the chart to read every line's real value on that day.",
          "Recovery, strain, sleep and km are 7-day averages (km is the 7-day total) so the lines aren't too jumpy.",
          "Pick 1M, 3M, 6M or 1Y to change the range.",
        ],
      },
    ],
  },
  running: {
    title: "Running trend",
    intro: "How your running is going over the last 6 months.",
    parts: [
      {
        h: "What's here",
        items: [
          "Race estimates: 5K, 10K and half marathon times from your best run of 3 km+ in the last 8 weeks. Training runs make them a little cautious.",
          "Km per week: the last 26 weeks. This week is green.",
          "Running fitness: how fast you run for your heart rate, averaged over your runs, as a % change. Easy and recovery runs are left out.",
          "After 2 weeks without running the line fades and turns dashed.",
        ],
      },
    ],
  },
  strength: {
    title: "Strength trend",
    intro: "How your lifting is going.",
    parts: [
      {
        h: "What's here",
        items: [
          "Strength line: a running average of every session on your Block planner lifts (the estimated max of your best sets), as a % change.",
          "After 2 weeks without lifting the line fades and turns dashed.",
          "Compound lifts: tap one to see its estimated one-rep max over time and every session.",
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
          "Strength and running lines on the same dates as your weight, as a % change, so you can see if you got stronger or fitter as your weight moved.",
          "Easy runs are left out. After 2 weeks off a line fades and turns dashed.",
        ],
      },
    ],
  },
  recovery: {
    title: "Recovery, HRV, strain, sleep and calories",
    intro: "Your WHOOP numbers over a week, a month or 6 months.",
    parts: [
      {
        h: "Reading it",
        items: [
          "Average: for the period shown, with the change from the period before.",
          "‹ › steps back and forward in time. W, M and 6M change the length.",
          "Bars are days. The white lines are the average for each week (or month).",
          "Tap or slide along the chart to see a day: its recovery, sleep, strain and the strain of each session.",
          "Breakdown: how many days fell in each band.",
          "Recovery: green 67%+ ready to push, yellow go steady, red take it easy. Strain is how hard the whole day was, 0 to 21.",
          "Calories: everything you burned that day, workouts and resting, as WHOOP counts it. Today is left out of the average as it isn't finished.",
          "Recovery shows what's behind it: HRV, resting heart rate, blood oxygen, skin temperature and breathing rate. Tap HRV or resting heart rate for their own trend.",
          "Sleep shows the average night: deep, REM, light and awake time, when you usually fall asleep and wake, how much sleep you needed and got, and how often you woke up.",
          "Green arrows are changes in the good direction, amber the other way.",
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
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function close() {
    setOpen(false);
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
