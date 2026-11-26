import Link from "next/link";
import { redirect } from "next/navigation";
import Shell from "@/components/Shell";
import { addDays, label, today, weekStart } from "@/lib/dates";
import { currentBlock, listBlocks } from "@/lib/blocks";
import { createBlock } from "./actions";

export const metadata = { title: "Strength block" };

export default async function StrengthHome({ searchParams }: PageProps<"/strength">) {
  const { all } = await searchParams;
  if (!all) {
    const b = await currentBlock();
    if (b) redirect(`/strength/block/${b.id}`);
  }
  const blocks = await listBlocks();
  const t = today();
  const nextMonday = weekStart(t) === t ? t : addDays(weekStart(t), 7);

  return (
    <Shell title="Strength blocks" subtitle="Plan a 6-week block">
      {blocks.length > 0 && (
        <ul className="mb-4 space-y-2">
          {blocks.map((b) => (
            <li key={b.id}>
              <Link href={`/strength/block/${b.id}`} className="card flex items-center justify-between">
                <span className="font-semibold">{b.name}</span>
                <span className="text-sm text-zinc-400">
                  {label(b.startDay, { day: "numeric", month: "short" })} · {b.weeks} wks
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <form action={createBlock} className="card space-y-3">
        <h2 className="label">New block</h2>
        <p className="text-sm text-zinc-400">
          Starts with Box Squat, Bench Press, Deadlift, Power Clean and Bent Over Row. You can change them after.
        </p>
        <input name="name" placeholder="Name, e.g. Winter strength" className="input" maxLength={80} />
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm text-zinc-400">
            Starts
            <input name="start" type="date" defaultValue={nextMonday} className="input mt-1" />
          </label>
          <label className="text-sm text-zinc-400">
            Weeks
            <input name="weeks" inputMode="numeric" defaultValue={6} className="input mt-1" />
          </label>
        </div>
        <button className="btn-primary w-full">Create block</button>
      </form>
    </Shell>
  );
}
