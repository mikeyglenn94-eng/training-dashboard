/**
 * Home / Third Space on the Schedule's week: one choice per weekday that stays until changed
 * (Mikey, Jan 2027: "not a week by week task"). It is the Where view's usual week, so both agree.
 * Safe in the browser and in tests.
 */
import type { DayPlan } from "./where";

export const DAY_PLACES = [
  { id: "home", label: "Home", day: "border-sky-400/40 bg-sky-400/10", on: "bg-sky-400 text-zinc-950" },
  { id: "third_space", label: "Third Space", day: "border-fuchsia-400/40 bg-fuchsia-400/10", on: "bg-fuchsia-400 text-zinc-950" },
] as const;

export type DayPlace = (typeof DAY_PLACES)[number]["id"];

const idOf = (name: string) => DAY_PLACES.find((p) => p.label.toLowerCase() === name.trim().toLowerCase())?.id ?? null;

/** Which of the two a day's plan has (both, if he's at each at different times). */
export function placesIn(plan: DayPlan | null): DayPlace[] {
  return DAY_PLACES.map((p) => p.id).filter((id) => plan?.slots.some((s) => idOf(s.place) === id));
}

/** Click a place: on → off, off → on (swapping the other one out). Times, classes and notes are kept. */
export function togglePlace(plan: DayPlan | null, id: DayPlace): DayPlan {
  const label = DAY_PLACES.find((p) => p.id === id)!.label;
  const slots = plan?.slots ?? [];
  const note = plan?.note ?? "";
  if (slots.some((s) => idOf(s.place) === id)) {
    return { rest: false, note, slots: slots.map((s) => (idOf(s.place) === id ? { ...s, place: "" } : s)).filter((s) => s.place || s.classes) };
  }
  const other = slots.findIndex((s) => idOf(s.place) !== null);
  const at = other >= 0 ? other : slots.findIndex((s) => !s.place);
  if (at >= 0) return { rest: false, note, slots: slots.map((s, i) => (i === at ? { ...s, place: label } : s)) };
  return { rest: false, note, slots: [...slots.slice(0, 3), { when: "any", place: label, classes: "" }] };
}
