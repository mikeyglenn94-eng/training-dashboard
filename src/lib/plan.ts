export type PlannedExercise = {
  name: string;
  target: string;
  sets: number;
  repsHint: string;
  weightHint: string;
  /** Different reps per set, e.g. "10/8/6/4". */
  repsList?: string[];
  /** Exercises from one "Superset: a / b" or "Circuit: a / b / c" line share this. */
  group?: string;
};

/**
 * Turn a session's details (one line per exercise) into exercises to log.
 * Understands lines like "Bench press 4 x 6-8", "Squat 5x5 @ 100kg" and
 * "Superset: curl / pushdown 3 x 12" (split into two exercises).
 */
export function parsePlan(notes: string): PlannedExercise[] {
  const out: PlannedExercise[] = [];
  for (const [lineNo, raw] of notes.split("\n").entries()) {
    const line = raw.replace(/^[-•*\d.)\s]+(?=[A-Za-z])/, "").trim();
    if (!line) continue;
    // Pyramid sets, e.g. "Bench press 10/8/6/4"
    const pyr = line.match(/^(.*?)[\s:,-]+(\d{1,3}(?:\s*\/\s*\d{1,3}){1,11})\b(.*)$/);
    if (pyr) {
      const repsList = pyr[2].split("/").map((x) => x.trim());
      const rest = pyr[3].trim();
      out.push({
        name: pyr[1].charAt(0).toUpperCase() + pyr[1].slice(1),
        target: `${repsList.join("/")}${rest ? " " + rest : ""}`,
        sets: repsList.length,
        repsHint: "",
        weightHint: "",
        repsList,
      });
      continue;
    }
    const m = line.match(/^(.*?)[\s:,-]+(\d{1,2})\s*[x×]\s*(\d{1,3}(?:\s*[-–]\s*\d{1,3})?)\b(.*)$/i);
    const body = m ? m[1] : line;
    const sets = m ? Math.min(Number(m[2]), 12) : 3;
    const reps = m ? m[3].replace(/\s/g, "") : "";
    const rest = m ? m[4].trim() : "";
    const weight = rest.match(/(\d+(?:\.\d+)?)\s*kg/i)?.[1] ?? "";
    const target = m ? `${sets} x ${reps}${rest ? " " + rest : ""}` : "";
    const names = body
      .replace(/^(super\s*set|giant\s*set|circuit|tri\s*set)\s*:?\s*/i, "")
      .split(/\s+\/\s+|\s*\+\s*/)
      .map((n) => n.trim())
      .filter(Boolean);
    const group = names.length > 1 ? `plan${lineNo}` : undefined;
    for (const name of names.length ? names : [body]) {
      out.push({ name: name.charAt(0).toUpperCase() + name.slice(1), target, sets, repsHint: reps, weightHint: weight, group });
    }
  }
  return out.slice(0, 30);
}
