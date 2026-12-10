import type { Exercise } from "@/lib/data";

/** Tidy logged sets from the app or the Claude connector: names trimmed, "87,5" accepted, empty sets dropped. */
export function cleanExercises(raw: unknown): Exercise[] {
  if (!Array.isArray(raw)) return [];
  const num = (v: unknown) => {
    // Accept "87,5" as well as "87.5".
    const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", "."));
    return Number.isFinite(n) && n >= 0 && n < 10000 ? n : null;
  };
  return raw
    .map((e) => ({
      name: String(e?.name ?? "").trim().slice(0, 80),
      note: String(e?.note ?? "").trim().slice(0, 500) || undefined,
      sets: (Array.isArray(e?.sets) ? e.sets : [])
        .map((s: { weight?: unknown; reps?: unknown; drop?: unknown }) => ({ weight: num(s?.weight), reps: num(s?.reps), ...(s?.drop === true ? { drop: true } : {}) }))
        .filter((s: { weight: number | null; reps: number | null }) => s.weight !== null || s.reps !== null)
        // A drop always follows a set: one left first (its set was removed) becomes a normal set.
        .map((s: { weight: number | null; reps: number | null; drop?: boolean }, i: number) => (i === 0 && s.drop ? { weight: s.weight, reps: s.reps } : s))
        .slice(0, 40),
    }))
    // Keep an exercise with a note even before any sets are logged.
    .filter((e) => e.name && (e.sets.length || e.note))
    .slice(0, 30);
}

/**
 * The logger's exercise names in the order shown (as typed). Keeps a dragged order, and exercises
 * added with no sets yet, when the session is opened again.
 */
export function cleanOrder(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((x) => String(x ?? "").trim().slice(0, 80)).filter(Boolean).slice(0, 30);
}

/** Supersets/circuits from the logger: lowercased exercise name → group letter (A–Z). */
export function cleanGroups(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw).slice(0, 30)) {
    const name = k.trim().toLowerCase().slice(0, 80);
    if (name && typeof v === "string" && /^[A-Z]$/.test(v)) out[name] = v;
  }
  return out;
}

/** Planned exercise names (lowercased) that were removed in the logger, so they don't come back. */
export function cleanSkipped(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map((x) => String(x ?? "").trim().toLowerCase().slice(0, 80)).filter(Boolean))].slice(0, 30);
}
