/** A safe "back to the calendar" link from ?back=, falling back to that day's view. */
export function scheduleBack(back: unknown, day: string): string {
  return typeof back === "string" && back.startsWith("/schedule") ? back : day ? `/schedule?view=day&date=${day}` : "/schedule";
}
