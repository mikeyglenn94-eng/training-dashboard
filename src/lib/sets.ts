/**
 * Drop sets: a set marked `drop` is a drop from the set before it (same set, lighter weight, no rest).
 * They count for volume but not as extra sets, and aren't used for best sets or 1RM estimates.
 */
export type SetLike = { weight: number | null; reps: number | null; drop?: boolean };

/** The working sets, without drops. */
export const mainSets = <T extends SetLike>(sets: T[]): T[] => sets.filter((s) => !s.drop);

/** "80×8 ↘ 60×6, 80×8": drops follow their set with an arrow. */
export function setText(sets: SetLike[], sep = ", "): string {
  let out = "";
  sets.forEach((s, i) => {
    const one = `${s.weight ?? "BW"}×${s.reps ?? "?"}`;
    out += i === 0 ? one : s.drop ? ` ↘ ${one}` : `${sep}${one}`;
  });
  return out;
}
