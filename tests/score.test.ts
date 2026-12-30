/** The plan score (src/lib/score-core.ts): runs against the coach's plan, lifting against the Board. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { liftPlanScore, runPlanScore } from "../src/lib/score-core.ts";

test("a run done exactly as planned scores 5", () => {
  const s = runPlanScore({
    plannedKm: 10,
    doneMeters: 10020,
    paces: [{ label: "6k tempo", meters: 6000, pace: 262, lo: 260, hi: 265 }],
  })!;
  assert.equal(s.score, 5);
  assert.match(s.reasons[0], /Full distance/);
});

test("an easy run done too fast loses points, like too slow does", () => {
  const plan = { plannedKm: 8, doneMeters: 8000 };
  const fast = runPlanScore({ ...plan, paces: [{ label: "Pace", meters: 8000, pace: 300, lo: 330, hi: 345 }] })!;
  const slow = runPlanScore({ ...plan, paces: [{ label: "Pace", meters: 8000, pace: 375, lo: 330, hi: 345 }] })!;
  assert.ok(fast.score < 4);
  assert.equal(fast.score, slow.score);
  assert.match(fast.reasons[1], /faster than planned/);
});

test("reps: counts the ones on pace and says which way the others were off", () => {
  const rep = (pace: number) => ({ label: "Rep", meters: 1000, pace, lo: 240, hi: 245 });
  const s = runPlanScore({ plannedKm: null, doneMeters: 9000, paces: [rep(242), rep(244), rep(252), rep(230), rep(243)] })!;
  assert.match(s.reasons[0], /3 of 5 parts on pace · 1 too fast · 1 too slow/);
  assert.ok(s.score >= 3.5 && s.score < 5);
});

test("a run cut short scores lower", () => {
  const s = runPlanScore({ plannedKm: 12, doneMeters: 6000, paces: [] })!;
  assert.equal(s.score, 3);
  assert.match(s.reasons[0], /6.0 of 12 km/);
});

test("nothing to judge a run on gives no score", () => {
  assert.equal(runPlanScore({ plannedKm: null, doneMeters: 5000, paces: [] }), null);
});

test("lifting: every set done at the Board's targets scores 5", () => {
  const s = liftPlanScore({
    plannedSets: 8,
    doneSets: 8,
    lifts: [{ name: "Squat", targets: [{ weight: 100, reps: 5 }, { weight: 100, reps: 5 }, { weight: 100, reps: 5 }], done: [{ weight: 100, reps: 5 }, { weight: 100, reps: 5 }, { weight: 102, reps: 5 }] }],
  })!;
  assert.equal(s.score, 5);
  assert.deepEqual(s.reasons, ["8 of 8 planned sets", "Squat: 3 of 3 sets at target"]);
});

test("lifting: missed reps and a lighter weight bring it down", () => {
  const s = liftPlanScore({
    plannedSets: 8,
    doneSets: 8,
    lifts: [{ name: "Bench press", targets: [{ weight: 80, reps: 8 }, { weight: 80, reps: 8 }, { weight: 80, reps: 8 }], done: [{ weight: 80, reps: 8 }, { weight: 80, reps: 6 }, { weight: 75, reps: 8 }] }],
  })!;
  assert.ok(s.score < 5 && s.score >= 3);
  assert.match(s.reasons[1], /1 of 3 sets at target/);
});

test("lifting with no Board targets is just sets done", () => {
  const s = liftPlanScore({ plannedSets: 10, doneSets: 5, lifts: [] })!;
  assert.equal(s.score, 3);
});
