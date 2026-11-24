import Link from "next/link";
import Shell from "@/components/Shell";
import { sql } from "@/lib/db";
import { tonnage, type Exercise } from "@/lib/data";
import { label } from "@/lib/dates";

export const metadata = { title: "Lifts" };

/** Estimated one-rep max (Epley). */
function e1rm(w: number, r: number) {
  return r === 1 ? w : w * (1 + r / 30);
}

export default async function Lifts() {
  const rows = await sql("SELECT * FROM strength_sessions ORDER BY day DESC, id DESC LIMIT 200");
  const sessions = rows.map((r) => ({
    id: r.id as number,
    day: r.day as string,
    title: r.title as string,
    exercises: (typeof r.exercises === "string" ? JSON.parse(r.exercises) : r.exercises) as Exercise[],
  }));

  const best = new Map<string, { name: string; e1rm: number; weight: number; reps: number; day: string }>();
  for (const s of sessions)
    for (const e of s.exercises)
      for (const set of e.sets) {
        if (!set.weight || !set.reps || set.reps > 12) continue;
        const v = e1rm(set.weight, set.reps);
        const key = e.name.trim().toLowerCase();
        if (!best.has(key) || best.get(key)!.e1rm < v)
          best.set(key, { name: e.name, e1rm: v, weight: set.weight, reps: set.reps, day: s.day });
      }
  const prs = [...best.values()].sort((a, b) => b.e1rm - a.e1rm).slice(0, 6);

  return (
    <Shell title="Lifts" subtitle="Weight training" action={<Link href="/lifts/new" className="btn-primary h-10 px-4 text-sm">+ Log</Link>}>
      {prs.length > 0 && (
        <section className="card mb-4">
          <h2 className="label mb-2">Best lifts</h2>
          <ul className="divide-y divide-white/5">
            {prs.map((p) => (
              <li key={p.name} className="flex items-center justify-between py-2">
                <span className="truncate font-medium">{p.name}</span>
                <span className="text-right">
                  <span className="font-semibold tabular-nums">{p.weight} kg × {p.reps}</span>
                  <span className="block text-xs text-zinc-500">est. 1RM {Math.round(p.e1rm)} kg</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sessions.length === 0 ? (
        <div className="card py-10 text-center">
          <p className="text-zinc-400">No lifting sessions logged yet.</p>
          <Link href="/lifts/new" className="btn-primary mt-4">Log your first session</Link>
        </div>
      ) : (
        <ul className="space-y-2">
          {sessions.map((s) => (
            <li key={s.id}>
              <Link href={`/lifts/${s.id}`} className="card block">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="truncate font-semibold">{s.title}</p>
                  <span className="shrink-0 text-xs text-zinc-500">{label(s.day, { weekday: "short", day: "numeric", month: "short" })}</span>
                </div>
                <p className="mt-1 truncate text-sm text-zinc-400">
                  {s.exercises.map((e) => e.name).join(", ") || "No exercises"}
                </p>
                {tonnage(s.exercises) > 0 && (
                  <p className="mt-1 text-xs text-zinc-500">{Math.round(tonnage(s.exercises)).toLocaleString("en-GB")} kg total</p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}
