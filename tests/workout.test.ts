/**
 * The run breakdown (src/lib/workout.ts): plans written every way the coach writes them, split
 * against made-up runs and real ones. `npm test` runs this, and it must pass before every deploy.
 *
 * When a run comes out wrong, add it here: save its stream (time, distance, heart rate) to
 * tests/fixtures/ and write down the paces it should show.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkBreakdown, isStructured, parsePlanParts, splitRun, type Part, type Stream } from "../src/lib/workout.ts";

// ---------- helpers ----------

/** A made-up run, one sample a second: [seconds, pace in s/km (0 = standing still), HR]. */
function run(...segs: [number, number, number][]): Stream {
  const t = [0], d = [0], hr: (number | null)[] = [120];
  let T = 0, D = 0;
  for (const [secs, pace, h] of segs)
    for (let i = 0; i < secs; i++) {
      T++;
      if (pace) D += 1000 / pace;
      t.push(T);
      d.push(D);
      hr.push(h);
    }
  return { t, d, hr };
}

const shape = (plan: string) =>
  parsePlanParts(plan).map((p) => `${p.type}:${p.len.kind === "dist" ? `${p.len.m}m` : `${p.len.s}s`}${p.type === "work" && p.rest ? `+${p.rest}s` : ""}`);

/** Paces of each part (and labels), checked to within `tol` seconds per km. */
function expectPaces(parts: Part[], want: [string, number][], tol = 3) {
  assert.equal(parts.length, want.length, `parts: ${parts.map((p) => p.label).join(", ")}`);
  want.forEach(([label, pace], i) => {
    assert.ok(parts[i].label.startsWith(label), `part ${i}: "${parts[i].label}" should start "${label}"`);
    assert.ok(parts[i].pace != null && Math.abs(parts[i].pace! - pace) <= tol, `${parts[i].label}: pace ${parts[i].pace?.toFixed(1)} should be ~${pace}`);
  });
}

// ---------- reading the plan ----------

test("warm-up and cool-down, written every way", () => {
  assert.deepEqual(shape("2k warm up\n6k @ 4:20-4:30min/km\n2k warm down"), ["warm:2000m", "work:6000m", "cool:2000m"]);
  assert.deepEqual(shape("2k WU\r\n2 x 2k @ 4:00-4:10min/km (90\" off)\r\n2 x 1k @ 3:50-4:00min/km (90\" off)\r\n2k WD"), ["warm:2000m", "work:2000m+90s", "work:2000m+90s", "work:1000m+90s", "work:1000m+90s", "cool:2000m"]);
  assert.deepEqual(shape("2k WU\n2 x 4k @ 4:30/km (2' off)\n1k WD"), ["warm:2000m", "work:4000m+120s", "work:4000m+120s", "cool:1000m"]);
  assert.deepEqual(shape("2km warm-up\n3 x 1k @ 3:50/km, 90s rest\n2km CD"), ["warm:2000m", "work:1000m+90s", "work:1000m+90s", "work:1000m+90s", "cool:2000m"]);
  assert.deepEqual(shape("10 min warm-up\n5 x 5mins @ 4:10-4:20min/km (90 sec off)\n10 min cool down"), ["warm:600s", ...Array(5).fill("work:300s+90s"), "cool:600s"]);
  assert.deepEqual(shape("2k warm up\n5 x 5mins @ 4:10-4:20min/km (90 sec off)\n2k warm down\n(approx. 10k total volume)"), ["warm:2000m", ...Array(5).fill("work:300s+90s"), "cool:2000m"]);
});

test("an unnamed first and last line around reps are the warm-up and cool-down", () => {
  assert.deepEqual(shape("2k easy\n4 x 1k @ 3:50/km (90s off)\n2k easy"), ["warm:2000m", ...Array(4).fill("work:1000m+90s"), "cool:2000m"]);
  // A first line with its own target pace is part of the work, not a warm-up.
  assert.deepEqual(shape("2k WU\n1200m at 4:05/km\n2 min rest\n4 x 400m at 3:50/km, 60s rest\n1k CD")[1], "work:1200m+120s");
});

test("rests on their own line, and in every unit", () => {
  assert.deepEqual(shape("2k WU\n3 x 2k @ 4:00/km\n2 min rest\n1k WD"), ["warm:2000m", "work:2000m", "work:2000m", "work:2000m+120s", "cool:1000m"]);
  assert.deepEqual(shape("1k WU\n4 x 400m @ 3:40/km (75-90 sec off)\n1k CD").slice(1, 2), ["work:400m+90s"]);
});

test("paces and speeds in the plan aren't read as distances", () => {
  assert.deepEqual(shape("700m warm-up at 5:15/km (11.4 km/h)\n10 x 400m at 3:50/km (15.7 km/h), 60s rest between reps\n750m cool-down at 5:15/km (11.4 km/h)"), ["warm:700m", ...Array(10).fill("work:400m+60s"), "cool:750m"]);
});

test("what's worth breaking down", () => {
  assert.equal(isStructured(parsePlanParts("2k WU\n2 x 2k @ 4:00/km\n2k WD")), true);
  assert.equal(isStructured(parsePlanParts("8km at 5:15/km")), true); // long: gets its km
  assert.equal(isStructured(parsePlanParts("Easy run, keep it chatty")), false);
});

// ---------- splitting real runs ----------

test("21 Dec 'Speed stuff' (real run: WU/WD, 90\" rests, a 6-min watch pause in the warm-up, cool-down run 40 m short)", () => {
  const s = JSON.parse(fs.readFileSync(new URL("./fixtures/run-2026-12-21-speed.json", import.meta.url), "utf8")) as Stream;
  const plan = parsePlanParts("2k WU\r\n2 x 2k @ 4:00-4:10min/km (90\" off)\r\n2 x 1k @ 3:50-4:00min/km (90\" off)\r\n2k WD");
  const parts = splitRun(plan, s);
  // The fixture is Strava's 400-point version of the run, so allow a few seconds either way.
  expectPaces(parts, [["Warm-up", 308], ["Rep 1 of 2 · 2 km", 246], ["Rep 2 of 2 · 2 km", 243], ["Rep 1 of 2 · 1 km", 231], ["Rep 2 of 2 · 1 km", 230], ["Cool-down", 308]], 4);
  assert.deepEqual(checkBreakdown(plan, parts), []);
  // Each rep is its full length (a rep shown as "1.97 km" for a planned 2k looks wrong).
  for (const [i, m] of [[1, 2000], [2, 2000], [3, 1000], [4, 1000]]) assert.ok(parts[i].distance_m >= m * 0.995, `${parts[i].label}: ${Math.round(parts[i].distance_m)} m`);
});

// ---------- splitting made-up runs ----------

test("2k / 6k tempo / 2k on a run of exactly 10 km: the 6k is never dropped, and has its km", () => {
  const plan = parsePlanParts("2k warm up\n6k @ 4:20-4:30min/km\n2k warm down");
  const parts = splitRun(plan, run([660, 330, 140], [1584, 264, 166], [660, 330, 150]));
  expectPaces(parts, [["Warm-up", 330], ["6 km", 264], ["Cool-down", 330]]);
  assert.equal(parts[1].splits?.length, 6);
  assert.equal(parts[0].splits?.length, 2); // 2 km and up: per km too
  assert.deepEqual(checkBreakdown(plan, parts), []);
});

test("a tempo block stopped early shows what was run, marked cut short", () => {
  const plan = parsePlanParts("2k warm up\n6k @ 4:20-4:30min/km\n2k warm down");
  const parts = splitRun(plan, run([660, 330, 140], [1056, 264, 166], [660, 330, 150]));
  expectPaces(parts, [["Warm-up", 330], ["6 km · cut short", 264], ["Cool-down", 330]]);
});

test("reps with rests between them: no rest ends up inside a rep", () => {
  const plan = parsePlanParts("2k WU\n3 x 2km @ 4:15/km (2 min off)\n2k CD");
  const parts = splitRun(plan, run([660, 330, 140], [510, 255, 166], [120, 0, 140], [510, 255, 167], [120, 600, 140], [510, 255, 168], [660, 330, 150]));
  expectPaces(parts, [["Warm-up", 330], ["Rep 1 of 3", 255], ["Rep 2 of 3", 255], ["Rep 3 of 3", 255], ["Cool-down", 330]]);
  assert.deepEqual(checkBreakdown(plan, parts), []);
});

test("rests a bit longer than planned still don't leak into reps", () => {
  const plan = parsePlanParts("2k WU\n4 x 1k @ 3:50/km (90s off)\n2k WD");
  const parts = splitRun(plan, run([660, 330, 140], [230, 230, 175], [150, 0, 140], [230, 230, 176], [170, 700, 140], [230, 230, 177], [140, 0, 140], [230, 230, 178], [660, 330, 150]));
  expectPaces(parts, [["Warm-up", 330], ["Rep 1", 230], ["Rep 2", 230], ["Rep 3", 230], ["Rep 4", 230], ["Cool-down", 330]]);
});

test("a watch pause doesn't count towards pace", () => {
  const plan = parsePlanParts("2k WU\n2 x 2k @ 4:00/km (90\" off)\n2k WD");
  // 1 km, a 6-minute stop, then the second km of the warm-up.
  const parts = splitRun(plan, run([330, 330, 140], [360, 0, 100], [330, 330, 140], [490, 245, 170], [90, 0, 140], [490, 245, 172], [660, 330, 150]));
  expectPaces(parts, [["Warm-up", 330], ["Rep 1", 245], ["Rep 2", 245], ["Cool-down", 330]]);
});

test("a cool-down run shorter than planned doesn't eat the last rep", () => {
  const plan = parsePlanParts("2k WU\n2 x 1k @ 3:50/km (90\" off)\n2k WD");
  const parts = splitRun(plan, run([660, 330, 140], [230, 230, 175], [90, 0, 140], [230, 230, 176], [600, 330, 150])); // ~1.8 km cool-down
  expectPaces(parts, [["Warm-up", 330], ["Rep 1", 230], ["Rep 2", 230], ["Cool-down", 330]]);
});

test("time-based reps", () => {
  const plan = parsePlanParts("2k warm up\n5 x 5mins @ 4:10-4:20min/km (90 sec off)\n2k warm down");
  const segs: [number, number, number][] = [[660, 330, 140]];
  for (let r = 0; r < 5; r++) segs.push([300, 255, 165], [90, 480, 140]);
  segs.push([660, 330, 150]);
  const parts = splitRun(plan, run(...segs));
  expectPaces(parts, [["Warm-up", 330], ...[1, 2, 3, 4, 5].map((i) => [`Rep ${i} of 5`, 255] as [string, number]), ["Cool-down", 330]]);
});

test("one long block with nothing around it is the whole run, by km", () => {
  const parts = splitRun(parsePlanParts("8km at 5:15/km"), run([2520, 315, 150]));
  expectPaces(parts, [["8 km", 315]]);
  assert.equal(parts[0].splits?.length, 8);
});

// ---------- the checks shown on the page ----------

test("a missing rep is flagged", () => {
  const plan = parsePlanParts("2k warm up\n5 x 5mins @ 4:10-4:20min/km (90 sec off)\n2k warm down");
  const segs: [number, number, number][] = [[660, 330, 140]];
  for (let r = 0; r < 4; r++) segs.push([300, 255, 165], [90, 480, 140]);
  segs.push([660, 330, 150]);
  const warnings = checkBreakdown(plan, splitRun(plan, run(...segs)));
  assert.ok(warnings.some((w) => w.includes("4 of the 5")), warnings.join(" / "));
});

test("a stop in the middle of a rep is flagged", () => {
  const plan = parsePlanParts("2k WU\n2 x 2k @ 4:00/km\n2k WD"); // no rest written
  const parts = splitRun(plan, run([660, 330, 140], [245, 245, 170], [60, 900, 150], [245, 245, 170], [490, 245, 172], [660, 330, 150]));
  const warnings = checkBreakdown(plan, parts);
  assert.ok(warnings.length > 0, "expected a warning");
});

test("a plan where the warm-up can't be told apart is flagged", () => {
  const plan = parsePlanParts("2k @ 5:30/km\n3 x 1k @ 3:50/km (90s off)\n2k @ 5:30/km");
  const warnings = checkBreakdown(plan, splitRun(plan, run([660, 330, 140], [230, 230, 175], [90, 0, 140], [230, 230, 176], [90, 0, 140], [230, 230, 177], [660, 330, 150])));
  assert.ok(warnings.some((w) => w.includes("warm-up")), warnings.join(" / "));
});

// ---------- 31 Dec 2026: "easy" lines, a pause as the block ends, targets with no "/km" ----------

const targets = (plan: string) => parsePlanParts(plan).map((p) => (p.target ? [p.target.lo, p.target.hi] : null));

test("31 Dec tempo (real run: 2.37 km warm-up, watch paused as the 6k ended), however the plan is worded", () => {
  const s = JSON.parse(fs.readFileSync(new URL("./fixtures/run-2026-12-31-tempo.json", import.meta.url), "utf8")) as Stream;
  for (const text of [
    "2.5k easy\n6k @ 4:15-4:25\n2.5k easy",
    "2.5k warm up\n6k @ 4:15-4:25/km\n2.5k cool down",
    "2.37k warm up\n6k @ 4:15-4:25\n2.5k cool down",
    "2.36k WU\n6k @ 4:15-4:25min/km\n2.5k CD",
  ]) {
    const plan = parsePlanParts(text);
    const parts = splitRun(plan, s);
    // The watch's own laps: 6.00 km in 25:28, km 4:22 4:18 4:17 4:12 4:13 4:06.
    expectPaces(parts, [["Warm-up", 316], ["6 km", 255], ["Cool-down", 294]]);
    assert.ok(Math.abs(parts[1].distance_m - 6000) <= 30, `${text}: main set ${Math.round(parts[1].distance_m)} m`);
    assert.ok(Math.abs(parts[2].distance_m - 2500) <= 30, `${text}: cool-down ${Math.round(parts[2].distance_m)} m`);
    [262, 258, 257, 252, 253, 246].forEach((want, i) => assert.ok(Math.abs(parts[1].splits![i].pace! - want) <= 3, `${text}: km ${i + 1} ${parts[1].splits![i].pace}`));
    assert.deepEqual(parts[1].target, { lo: 255, hi: 265 }); // what turns the green and amber on
    assert.deepEqual(checkBreakdown(plan, parts, s.d[s.d.length - 1]), []);
  }
});

test("target paces, written every way", () => {
  for (const line of ["6k @ 4:15-4:25", "6k @ 4:15-4:25/km", "6k @ 4:15-4:25min/km", "6k at 4:15-4:25", "6k 4:15-4:25", "6k @ 4:15 – 4:25"]) assert.deepEqual(targets(line), [[255, 265]], line);
  assert.deepEqual(targets("4k @ 4:30"), [[270, 270]]);
  assert.deepEqual(targets("2k @ 4min/km (2' rest)"), [[240, 240]]);
  // Not paces.
  for (const line of ["2k easy", "5 x 1k (1:30-2:00 rest)", "2k easy at 10:30", "1k at 4:30 mins"]) assert.ok(targets(line).every((t) => t === null), line);
});

test("a lone easy run isn't turned into a warm-up", () => {
  assert.deepEqual(shape("10k easy"), ["work:10000m"]);
  assert.deepEqual(shape("10k @ 5:15-5:30min/km into\n6k @ 4:20-4:30min/km"), ["work:10000m", "work:6000m"]);
});

test("the watch paused as a block ends, for pauses of any length", () => {
  const plan = parsePlanParts("2k easy\n5k @ 4:20-4:30\n2k easy");
  for (const pause of [5, 15, 40, 90, 300]) {
    const s = run([660, 330, 140], [1325, 265, 170], [pause, 0, 140], [660, 330, 150]);
    const parts = splitRun(plan, s);
    expectPaces(parts, [["Warm-up", 330], ["5 km", 265], ["Cool-down", 330]]);
    assert.ok(Math.abs(parts[1].distance_m - 5000) <= 50, `${pause}s: ${Math.round(parts[1].distance_m)} m`);
    assert.deepEqual(checkBreakdown(plan, parts, s.d[s.d.length - 1]), [], `${pause}s`);
  }
});

test("a warm-up run shorter or longer than planned doesn't shift the main set", () => {
  const plan = parsePlanParts("2.5k easy\n6k @ 4:15-4:25\n2.5k easy");
  for (const wu of [2200, 2370, 2500, 2700]) {
    const parts = splitRun(plan, run([Math.round((wu / 1000) * 330), 330, 140], [1560, 260, 175], [825, 330, 150]));
    expectPaces(parts, [["Warm-up", 330], ["6 km", 260], ["Cool-down", 330]], 4);
  }
});

test("3 Jan to 17 Jan sessions, as the coach wrote them", () => {
  // 10 Jan: easy into faster, no warm-up or cool-down.
  let plan = parsePlanParts("10k @ 5:15-5:30min/km into\r\n6k @ 4:20-4:30min/km");
  let s = run([3220, 322, 150], [1590, 265, 172]);
  let parts = splitRun(plan, s);
  expectPaces(parts, [["10 km", 322], ["6 km", 265]]);
  assert.deepEqual(checkBreakdown(plan, parts, s.d[s.d.length - 1]), []);

  // 17 Jan: each block quicker than the last.
  plan = parsePlanParts("2k easy\r\n4k @ 4:30\r\n4k @ 4:20\r\n4k @ 4:15\r\n2k @ 4:10\r\n2k easy\r\n\r\n*continuous");
  s = run([660, 330, 140], [1080, 270, 165], [1040, 260, 170], [1020, 255, 175], [500, 250, 180], [660, 330, 155]);
  parts = splitRun(plan, s);
  expectPaces(parts, [["Warm-up", 330], ["4 km", 270], ["4 km", 260], ["4 km", 255], ["2 km", 250], ["Cool-down", 330]]);
  assert.deepEqual(parts.map((p) => p.target?.lo ?? null), [null, 270, 260, 255, 250, null]);
  assert.deepEqual(checkBreakdown(plan, parts, s.d[s.d.length - 1]), []);

  // 4 Jan: "4-5 x 600m", run as 4 and as 5.
  plan = parsePlanParts("2k WU\r\n2k @ 4min/km (2' rest)\r\n4-5 x 600m @ 3:45-3:50min/km (75\" off)\r\n2k @ 4min/km (2' rest)");
  for (const reps of [4, 5]) {
    const segs: [number, number, number][] = [[660, 330, 140], [480, 240, 172], [120, 0, 130]];
    for (let r = 0; r < reps; r++) segs.push([137, 228, 176], [75, 0, 140]);
    segs.push([480, 240, 178]);
    s = run(...segs);
    parts = splitRun(plan, s);
    expectPaces(parts, [["Warm-up", 330], ["2 km", 240], ...Array.from({ length: reps }, (_, i) => [`Rep ${i + 1} of 4-5`, 228] as [string, number]), ["2 km", 240]], 4);
    assert.ok(!checkBreakdown(plan, parts, s.d[s.d.length - 1]).some((w) => /Found|cut short|shorter/.test(w)), `${reps} reps: ${checkBreakdown(plan, parts).join(" / ")}`);
  }
});

test("a part 'cut short' on a full-length run is flagged, not shown as if it were right", () => {
  const plan = parsePlanParts("2k WU\n6k @ 4:20/km\n2k CD");
  const part = (label: string, type: Part["type"], distance_m: number, pace: number): Part => ({ label, type, target: null, distance_m, seconds: (distance_m / 1000) * pace, pace, hr: null });
  const parts = [part("Warm-up", "warm", 2000, 330), part("6 km · cut short", "work", 4000, 260), part("Cool-down", "cool", 2000, 330)];
  assert.ok(checkBreakdown(plan, parts, 10000).some((w) => w.includes("probably off")));
  assert.ok(!checkBreakdown(plan, parts, 8000).some((w) => w.includes("probably off")));
});
