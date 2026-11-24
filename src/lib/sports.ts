export type Kind = "run" | "ride" | "swim" | "strength" | "wod" | "other";

export const KINDS: { id: Kind; label: string; color: string; dot: string }[] = [
  { id: "run", label: "Run", color: "text-emerald-400", dot: "bg-emerald-400" },
  { id: "ride", label: "Ride", color: "text-orange-400", dot: "bg-orange-400" },
  { id: "swim", label: "Swim", color: "text-sky-400", dot: "bg-sky-400" },
  { id: "strength", label: "Strength", color: "text-violet-400", dot: "bg-violet-400" },
  { id: "wod", label: "WOD", color: "text-amber-400", dot: "bg-amber-400" },
  { id: "other", label: "Other", color: "text-zinc-400", dot: "bg-zinc-400" },
];

export function kindInfo(k: string) {
  return KINDS.find((x) => x.id === k) ?? KINDS[KINDS.length - 1];
}

/** Map a Strava sport_type to one of our kinds. */
export function sportToKind(sport: string): Kind {
  if (/Run|Walk|Hike/.test(sport)) return "run";
  if (/Ride|Velomobile|Handcycle/.test(sport)) return "ride";
  if (/Swim/.test(sport)) return "swim";
  if (/Crossfit|HighIntensityIntervalTraining/.test(sport)) return "wod";
  if (/WeightTraining/.test(sport)) return "strength";
  return "other";
}

export function km(m: number): string {
  return (m / 1000).toFixed(m >= 10000 ? 0 : 1);
}
