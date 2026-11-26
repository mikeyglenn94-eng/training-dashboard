/** A safe "back" link from ?back= (the calendar or a strength block page), falling back to that day's view. */
export function scheduleBack(back: unknown, day: string): string {
  return typeof back === "string" && (back.startsWith("/schedule") || back.startsWith("/strength/"))
    ? back
    : day ? `/schedule?view=day&date=${day}` : "/schedule";
}
