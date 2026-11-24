import Link from "next/link";
import { notFound } from "next/navigation";
import Shell from "@/components/Shell";
import StrengthForm from "@/components/StrengthForm";
import { sql } from "@/lib/db";
import { exerciseNames } from "@/lib/data";
import { today } from "@/lib/dates";

export const metadata = { title: "Edit lifts" };

export default async function EditLift({ params }: PageProps<"/lifts/[id]">) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n)) notFound();
  const [row] = await sql("SELECT * FROM strength_sessions WHERE id = $1", [n]);
  if (!row) notFound();
  const names = await exerciseNames();
  const initial = {
    id: row.id,
    day: row.day,
    title: row.title,
    notes: row.notes,
    exercises: typeof row.exercises === "string" ? JSON.parse(row.exercises) : row.exercises,
  };
  return (
    <Shell title="Edit session" action={<Link href="/lifts" className="text-sm text-zinc-400">Back</Link>}>
      <StrengthForm initial={initial} names={names} last={{}} defaultDay={today()} />
    </Shell>
  );
}
