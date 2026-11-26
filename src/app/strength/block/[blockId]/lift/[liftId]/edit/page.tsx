import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Shell from "@/components/Shell";
import LiftSetup from "@/components/block/LiftSetup";
import { blockSettings, getBlock, liftBests } from "@/lib/blocks";
import { nameKey } from "@/lib/block";

export const metadata = { title: "Lift setup" };

export default async function LiftEdit({ params }: PageProps<"/strength/block/[blockId]/lift/[liftId]/edit">) {
  const { blockId, liftId } = await params;
  const b = await getBlock(Number(blockId));
  if (!b) notFound();
  const l = b.lifts.find((x) => x.id === liftId);
  if (!l) redirect(`/strength/block/${b.id}`);
  const [s, bests] = await Promise.all([blockSettings(), liftBests()]);
  const ready = l.startE1RM != null && l.goalE1RM != null;
  return (
    <Shell
      title={l.name}
      subtitle="Setup"
      action={
        <Link href={ready ? `/strength/block/${b.id}/lift/${l.id}` : `/strength/block/${b.id}`} className="pb-1 text-sm text-zinc-400">
          Cancel
        </Link>
      }
    >
      <LiftSetup blockId={b.id} weeks={b.weeks} lift={l} settings={s} history={bests[nameKey(l.name)] ?? null} />
    </Shell>
  );
}
