/**
 * Supersets and circuits in the logger: exercises next to each other that share a group id are done
 * together (2 = superset, 3+ = circuit). Pure helpers, used by the logger and its tests.
 */
export type Grouped = { group?: string };

let seq = 0;
export const newGroup = () => `g${++seq}`;

/**
 * Keep groups tidy: a group needs 2+ exercises next to each other; a lone member is ungrouped, and an
 * id that turns up again further down (after a drag) becomes a group of its own.
 */
export function tidy<T extends Grouped>(xs: T[]): T[] {
  const out = xs.map((x) => ({ ...x }));
  const seen = new Set<string>();
  for (let i = 0; i < out.length; ) {
    const g = out[i].group;
    let j = i + 1;
    if (g) while (j < out.length && out[j].group === g) j++;
    if (g) {
      if (j - i < 2) out[i].group = undefined;
      else if (seen.has(g)) {
        const n = newGroup();
        for (let k = i; k < j; k++) out[k].group = n;
        seen.add(n);
      } else seen.add(g);
    }
    i = j;
  }
  return out;
}

/** Link exercise i with the one after it (joining their groups), or split them apart if linked. */
export function toggleLink<T extends Grouped>(xs: T[], i: number): T[] {
  if (i < 0 || i + 1 >= xs.length) return xs;
  const out = xs.map((x) => ({ ...x }));
  const a = out[i].group;
  const b = out[i + 1].group;
  if (a && a === b) {
    const n = newGroup();
    for (let k = i + 1; k < out.length && out[k].group === a; k++) out[k].group = n;
    return tidy(out);
  }
  const g = a ?? b ?? newGroup();
  for (let k = i; k >= 0 && (k === i || (a && out[k].group === a)); k--) out[k].group = g;
  for (let k = i + 1; k < out.length && (k === i + 1 || (b && out[k].group === b)); k++) out[k].group = g;
  return tidy(out);
}

/** After a drag: dropped inside a group it joins it, next to its own group it stays, otherwise it leaves. */
export function regroupAfterDrop<T extends Grouped & { uid: string }>(xs: T[], uid: string): T[] {
  const i = xs.findIndex((x) => x.uid === uid);
  if (i < 0) return xs;
  const out = xs.map((x) => ({ ...x }));
  const me = out[i];
  const prev = out[i - 1]?.group;
  const next = out[i + 1]?.group;
  if (me.group && (prev === me.group || next === me.group)) return tidy(out);
  me.group = prev && prev === next ? prev : undefined;
  return tidy(out);
}

export type GroupPlace = { letter: string; pos: number; size: number };

/** Each exercise's place in its group ("A" 1 of 2), or null if it's on its own. Groups are lettered A, B, C… */
export function groupPlaces(xs: Grouped[]): (GroupPlace | null)[] {
  const out: (GroupPlace | null)[] = xs.map(() => null);
  let letter = 0;
  for (let i = 0; i < xs.length; ) {
    const g = xs[i].group;
    let j = i + 1;
    if (g) while (j < xs.length && xs[j].group === g) j++;
    if (g && j - i >= 2) {
      const l = String.fromCharCode(65 + (letter++ % 26));
      for (let k = i; k < j; k++) out[k] = { letter: l, pos: k - i + 1, size: j - i };
    }
    i = j;
  }
  return out;
}

/** What gets saved: lowercased exercise name → group letter, for grouped exercises only. */
export function groupMap(xs: (Grouped & { name: string })[]): Record<string, string> {
  const places = groupPlaces(xs);
  const map: Record<string, string> = {};
  xs.forEach((x, i) => {
    const n = x.name.trim().toLowerCase();
    if (places[i] && n) map[n] = places[i]!.letter;
  });
  return map;
}
