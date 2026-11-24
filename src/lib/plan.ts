export type PlannedExercise = { name: string; target: string; sets: number; repsHint: string; weightHint: string };

/**
 * Turn a session's details (one line per exercise) into exercises to log.
 * Understands lines like "Bench press 4 x 6-8", "Squat 5x5 @ 100kg" and
 * "Superset: curl / pushdown 3 x 12" (split into two exercises).
 */
export function parsePlan(notes: string): PlannedExercise[] {
  const out: PlannedExercise[] = [];
  for (const raw of notes.split("\n")) {
    const line = raw.replace(/^[-•*\d.)\s]+(?=[A-Za-z])/, "").trim();
    if (!line) continue;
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
    for (const name of names.length ? names : [body]) {
      out.push({ name: name.charAt(0).toUpperCase() + name.slice(1), target, sets, repsHint: reps, weightHint: weight });
    }
  }
  return out.slice(0, 30);
}
