/** A safe "back" link from ?back= (the calendar, a strength block page or home), falling back to that day's view. */
export function scheduleBack(back: unknown, day: string): string {
  return typeof back === "string" && (back.startsWith("/schedule") || back.startsWith("/strength/") || back === "/" || back.startsWith("/?"))
    ? back
    : day ? `/schedule?view=day&date=${day}` : "/schedule";
}
