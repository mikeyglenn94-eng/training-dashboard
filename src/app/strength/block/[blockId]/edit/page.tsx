import Link from "next/link";
import { notFound } from "next/navigation";
import Shell from "@/components/Shell";
import { blockSettings, getBlock } from "@/lib/blocks";
import { deleteBlock, saveBlockSettings, updateBlock } from "../../../actions";

export const metadata = { title: "Edit block" };

export default async function BlockEdit({ params }: PageProps<"/strength/block/[blockId]/edit">) {
  const { blockId } = await params;
  const b = await getBlock(Number(blockId));
  if (!b) notFound();
  const s = await blockSettings();
  const pct = Object.entries(s.repPct)
    .sort((a, c) => Number(c[0]) - Number(a[0]))
    .map(([r, p]) => `${r}: ${p}`)
    .join("\n");
  return (
    <Shell title="Edit block" subtitle={b.name} action={<Link href={`/strength/block/${b.id}`} className="pb-1 text-sm text-zinc-400">Back</Link>}>
      <form action={updateBlock} className="card space-y-3">
        <input type="hidden" name="id" value={b.id} />
        <label className="block text-sm text-zinc-400">
          Name
          <input name="name" defaultValue={b.name} className="input mt-1" maxLength={80} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm text-zinc-400">
            Starts
            <input name="start" type="date" defaultValue={b.startDay} className="input mt-1" />
          </label>
          <label className="text-sm text-zinc-400">
            Weeks
            <input name="weeks" inputMode="numeric" defaultValue={b.weeks} className="input mt-1" />
          </label>
        </div>
        <button className="btn-primary w-full">Save</button>
      </form>

      <form action={saveBlockSettings} className="card mt-4 space-y-3">
        <input type="hidden" name="back" value={`/strength/block/${b.id}`} />
        <h2 className="label">Plates and percentages (all blocks)</h2>
        <label className="block text-sm text-zinc-400">
          Bar (kg)
          <input name="bar" inputMode="decimal" defaultValue={s.bar} className="input mt-1" />
        </label>
        <label className="block text-sm text-zinc-400">
          Plates you have, per side (kg)
          <input name="plates" defaultValue={s.plates.join(", ")} className="input mt-1" />
        </label>
        <label className="block text-sm text-zinc-400">
          % of 1RM for each rep count (reps: %)
          <textarea name="repPct" defaultValue={pct} rows={9} className="input mt-1 font-mono text-sm" />
        </label>
        <button className="btn-ghost w-full">Save plates and percentages</button>
      </form>

      <details className="mt-6 text-center">
        <summary className="cursor-pointer list-none py-3 text-sm text-rose-400">Delete this block</summary>
        <form action={deleteBlock} className="card mt-2 space-y-2">
          <input type="hidden" name="id" value={b.id} />
          <p className="text-sm text-zinc-300">This deletes the plan for every lift. Your logged sessions are kept.</p>
          <button className="w-full rounded-xl bg-rose-500 py-3 font-semibold text-white">Yes, delete it</button>
        </form>
      </details>
    </Shell>
  );
}
