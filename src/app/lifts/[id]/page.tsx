import Link from "@/components/AppLink";
import { notFound, redirect } from "next/navigation";
import Shell from "@/components/Shell";
import StrengthForm from "@/components/StrengthForm";
import { sql } from "@/lib/db";
import { exerciseNames } from "@/lib/data";
import { uid } from "@/lib/user";

export const metadata = { title: "Edit lifts" };

// Older or unplanned logged sessions. Planned ones open on /session/[id].
export default async function EditLift({ params }: PageProps<"/lifts/[id]">) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n)) notFound();
  const [row] = await sql("SELECT * FROM strength_sessions WHERE id = $1 AND user_id = $2", [n, await uid()]);
  if (!row) notFound();
  if (row.planned_id) {
    const [p] = await sql("SELECT id FROM planned WHERE id = $1 AND user_id = $2", [row.planned_id, await uid()]);
    if (p) redirect(`/session/${p.id}`);
  }
  const names = await exerciseNames();
  return (
    <Shell title={row.title} subtitle="Logged session" action={<Link href="/" className="pb-1 text-sm text-zinc-400">Back</Link>}>
      <StrengthForm
        logged={{
          id: row.id,
          notes: row.notes,
          exercises: typeof row.exercises === "string" ? JSON.parse(row.exercises) : row.exercises,
          order: row.ex_order ?? [],
          groups: row.ex_groups ?? null,
        }}
        plan={[]}
        title={row.title}
        day={row.day}
        back="/"
        names={names}
        last={{}}
      />
    </Shell>
  );
}
