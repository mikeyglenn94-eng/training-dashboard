/** The nutrition score (src/lib/food-score.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { foodScore, goalsOn, withGoals, type FoodLevel, type ScoredItem } from "../src/lib/food-score.ts";

const f = (name: string, kcal: number, level: FoodLevel | null): ScoredItem => ({ name, kcal, level });
const goals = { kcal: 2000, protein: 150, carbs: 200 };
const whole = [f("Chicken and rice", 2000, "whole")];
const part = (s: ReturnType<typeof foodScore>, label: string) => s!.parts.find((p) => p.label === label)!.points;

test("on every goal with whole foods scores 10", () => {
  assert.equal(foodScore(goals, goals, whole)!.score, 10);
});

test("all processed loses exactly the whole-foods part", () => {
  const s = foodScore(goals, goals, [f("Pizza", 2000, "processed")])!;
  assert.equal(s.score, 7.5);
  assert.equal(s.worst, "Pizza");
});

test("too many and too few calories cost the same", () => {
  const over = foodScore({ ...goals, kcal: 2350 }, goals, whole);
  const under = foodScore({ ...goals, kcal: 1650 }, goals, whole);
  assert.equal(part(over, "Calories"), part(under, "Calories"));
  assert.ok(part(over, "Calories") < 2);
  assert.equal(part(foodScore({ ...goals, kcal: 2600 }, goals, whole), "Calories"), 0);
});

test("extra protein is fine, missing protein isn't", () => {
  assert.equal(part(foodScore({ ...goals, protein: 220 }, goals, whole), "Protein"), 2.5);
  assert.ok(part(foodScore({ ...goals, protein: 110 }, goals, whole), "Protein") < 2);
  assert.equal(part(foodScore({ ...goals, protein: 75 }, goals, whole), "Protein"), 0);
});

test("carbs have more room than calories", () => {
  assert.equal(part(foodScore({ ...goals, carbs: 219 }, goals, whole), "Carbs"), 2.5);
  assert.equal(part(foodScore({ ...goals, carbs: 300 }, goals, whole), "Carbs"), 0);
});

test("no score until most of the day has been sorted", () => {
  assert.equal(foodScore(goals, goals, [f("Oats", 1000, "whole"), f("New thing", 1000, null)]), null);
  assert.equal(foodScore(goals, goals, []), null);
});

test("new goals apply from the day they're set", () => {
  let list = withGoals([], "2027-01-02", goals);
  list = withGoals(list, "2027-02-01", { ...goals, kcal: 1800 });
  assert.equal(goalsOn(list, "2026-12-30")!.kcal, 2000);
  assert.equal(goalsOn(list, "2027-01-31")!.kcal, 2000);
  assert.equal(goalsOn(list, "2027-02-01")!.kcal, 1800);
  assert.equal(withGoals(list, "2027-02-01", goals).length, 2);
  assert.equal(goalsOn([], "2027-01-01"), null);
});
