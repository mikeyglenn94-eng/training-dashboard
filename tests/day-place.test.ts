/** Home / Third Space per weekday (src/lib/session-place.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { placesIn, togglePlace } from "../src/lib/session-place.ts";

test("click on, swap, click off", () => {
  const home = togglePlace(null, "home");
  assert.deepEqual(placesIn(home), ["home"]);
  const ts = togglePlace(home, "third_space");
  assert.deepEqual(placesIn(ts), ["third_space"]);
  assert.equal(ts.slots.length, 1);
  assert.deepEqual(togglePlace(ts, "third_space").slots, []);
});

test("times, classes and other places from the Where view are kept", () => {
  const plan = { rest: false, note: "x", slots: [{ when: "morning" as const, place: "Third Space", classes: "HIIT" }, { when: "evening" as const, place: "Office", classes: "" }] };
  const swapped = togglePlace(plan, "home");
  assert.deepEqual(swapped.slots[0], { when: "morning", place: "Home", classes: "HIIT" });
  assert.equal(swapped.slots[1].place, "Office");
  assert.equal(swapped.note, "x");
  assert.equal(togglePlace(plan, "third_space").slots[0].classes, "HIIT");
});

test("a rest day becomes a day at the place clicked", () => {
  const p = togglePlace({ rest: true, slots: [], note: "" }, "home");
  assert.equal(p.rest, false);
  assert.deepEqual(placesIn(p), ["home"]);
});
