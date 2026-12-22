/** The week planner (src/lib/planner-core.ts): drafting from the block, saved sessions, warnings. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { draftNotes, isHardRun, isHeavyLegs, mainLine, planWarnings, templatesFromHistory, weekTotals, type PlanItem } from "../src/lib/planner-core.ts";
import type { BoardLift } from "../src/lib/board-core.ts";

const lifts: BoardLift[] = [
  { id: "sq", name: "Squat", match: [], cells: [{ scheme: "2x10", target: "80" }, { scheme: "3x8", target: "85" }] },
  { id: "bp", name: "Bench press", match: [], cells: [{ scheme: "3/5/7", target: "100/90/80" }, { scheme: "", target: "" }] },
  { id: "dl", name: "Deadlift", match: [], cells: [{ scheme: "4/2/7", target: "140/175/120" }] },
];

test("the main line takes that week's numbers from the block", () => {
  assert.equal(mainLine("Back squat", lifts[0].cells[0]), "Back squat 2 x 10 @ 80 kg");
  assert.equal(mainLine("Bench press", lifts[1].cells[0]), "Bench press 3/5/7 @ 100/90/80 kg");
  assert.equal(mainLine("Bench press", lifts[1].cells[1]), "Bench press"); // empty week: just the name
  assert.equal(mainLine("Back squat", undefined), "Back squat");
});

test("a saved session drafted for week 2", () => {
  const t = { liftId: "sq", mainName: "Back squat", accessories: "Bulgarian split squat (Smith) 3 x 6-10 per leg\nLeg extension 3 x 10-15" };
  assert.equal(draftNotes(t, lifts, 2), "Back squat 3 x 8 @ 85 kg\nBulgarian split squat (Smith) 3 x 6-10 per leg\nLeg extension 3 x 10-15");
  assert.equal(draftNotes({ ...t, liftId: null, mainName: "" }, lifts, 2), "Bulgarian split squat (Smith) 3 x 6-10 per leg\nLeg extension 3 x 10-15");
});

test("saved sessions are made from Mikey's recent weeks", () => {
  const made = templatesFromHistory(
    [
      { day: "2026-12-07", weekday: 0, title: "Lower Push", notes: "Box squat 6/5/4/3\nBulgarian split squat (Smith) 3 x 6-10 per leg\nLeg extension 3 x 10-15" },
      { day: "2026-12-18", weekday: 4, title: "Lower Push", notes: "Back squat 2 x 10 @ 80kg\nBulgarian split squat (Smith) 3 x 6-10 per leg\nLeg extension 3 x 10-15" },
      { day: "2026-12-26", weekday: 5, title: "Lower Push", notes: "Back squat 2 x 10 @ 80kg\nBulgarian split squat (Smith) 3 x 6-10 per leg\nLeg extension 3 x 10-15" },
      { day: "2026-12-14", weekday: 0, title: "Upper", notes: "Bench press 3/5/7 @ 100/90/80 kg (heaviest set first)\nBent over row 4 x 8-12" },
      { day: "2026-12-21", weekday: 0, title: "Upper", notes: "Bench press 2/4/6 @ 105/95/85 kg (heaviest set first)\nBent over row 4 x 8-12" },
      { day: "2026-12-16", weekday: 2, title: "Arms", notes: "Superset: Cable bicep curl / Rope pushdown 3 x 10-12" },
      { day: "2026-12-22", weekday: 1, title: "Lower Pull", notes: "Deadlift 4/2/7 @ 140/175/120 kg\nRDL 3 x 6-8" },
    ],
    lifts,
  );
  const by = Object.fromEntries(made.map((t) => [t.title, t]));
  assert.deepEqual(Object.keys(by).sort(), ["Arms", "Lower Pull", "Lower Push", "Upper"]);
  assert.equal(by["Lower Push"].liftId, "sq");
  assert.equal(by["Lower Push"].mainName, "Back squat");
  assert.equal(by["Lower Push"].accessories, "Bulgarian split squat (Smith) 3 x 6-10 per leg\nLeg extension 3 x 10-15");
  assert.equal(by["Upper"].weekday, 0);
  assert.equal(by["Upper"].liftId, "bp");
  assert.equal(by["Upper"].accessories, "Bent over row 4 x 8-12");
  assert.equal(by["Arms"].liftId, null);
  assert.equal(by["Lower Pull"].mainName, "Deadlift");
});

test("which runs are hard and which lifting loads the legs", () => {
  assert.equal(isHardRun("Speed stuff", "2k WU\n2 x 2k @ 4:00-4:10min/km (90\" off)\n2k WD"), true);
  assert.equal(isHardRun("Tempo", "2k warm up\n6k @ 4:20-4:30min/km\n2k warm down"), true);
  assert.equal(isHardRun("Simmer & Boil", "2k WU\n2 x 4k alternating pace (4:15, 4:05, 4:15, 4:05)\n1k WD"), true);
  assert.equal(isHardRun("5 x 5mins", "2k warm up\n5 x 5mins @ 4:10-4:20min/km (90 sec off)\n2k warm down"), true);
  assert.equal(isHardRun("Easy", "8-10k"), false);
  assert.equal(isHardRun("Long run", "15-16k easy"), false);
  assert.equal(isHardRun("Easy 7.5km", "7.5km at 5:15/km"), false);
  assert.equal(isHeavyLegs("Lower Push", ""), true);
  assert.equal(isHeavyLegs("Lower Pull", ""), true);
  assert.equal(isHeavyLegs("Upper", "Bench press 3/5/7"), false);
  assert.equal(isHeavyLegs("Weightlifting", "Power clean 4 x 3"), false);
});

const item = (id: number, day: string, kind: string, title: string, notes = "", draft = false): PlanItem => ({ id, day, kind, title, notes, draft });
const week = ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"];
const dayName = (d: string) => d;

test("heavy legs on, or the day before, a hard run is flagged", () => {
  const w = planWarnings(week, [item(1, "2026-12-31", "strength", "Lower Push", "", true), item(2, "2027-01-01", "run", "Tempo", "2k warm up\n6k @ 4:20/km\n2k warm down")], { dayName });
  assert.ok(w.some((x) => x.includes("the day before Tempo")), w.join(" / "));
  const same = planWarnings(week, [item(1, "2027-01-01", "strength", "Lower Push"), item(2, "2027-01-01", "run", "Speed stuff")], { dayName });
  assert.ok(same.some((x) => x.includes("same day as Speed stuff")), same.join(" / "));
});

test("three hard days in a row, no rest day, and a big jump in km are flagged", () => {
  const items = week.map((d, i) => item(i, d, i < 3 ? "run" : "run", i < 3 ? "Intervals" : "Easy", i < 3 ? "2k WU\n5 x 1k @ 3:50/km (90s off)\n2k WD" : "10k"));
  const w = planWarnings(week, items, { dayName, lastWeekKm: 30 });
  assert.ok(w.some((x) => x.startsWith("Three hard days")), w.join(" / "));
  assert.ok(w.includes("No rest day this week."));
  assert.ok(w.some((x) => x.includes("more than 20% more")), w.join(" / "));
});

test("a sensible week has nothing to flag", () => {
  const items = [
    item(1, "2026-12-28", "run", "Speed stuff", "2k WU\n4 x 1k @ 3:50/km (90s off)\n2k WD"),
    item(2, "2026-12-28", "strength", "Upper"),
    item(3, "2026-12-29", "strength", "Lower Pull"),
    item(4, "2026-12-30", "run", "Easy", "8km"),
    item(5, "2027-01-01", "run", "Tempo", "2k warm up\n5k @ 4:20/km\n2k warm down"),
    item(6, "2027-01-02", "strength", "Lower Push"),
    item(7, "2027-01-03", "run", "Long run", "16k easy"),
  ];
  assert.deepEqual(planWarnings(week, items, { dayName, lastWeekKm: 45 }), []);
  const t = weekTotals(week, items);
  assert.equal(t.runs, 4);
  assert.equal(t.lifts, 3);
  assert.equal(t.restDays, 1);
});
