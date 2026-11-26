import Link from "next/link";
import { notFound } from "next/navigation";
import Shell from "@/components/Shell";
import LiftList, { type Item } from "@/components/block/LiftList";
import { blockSessions, blockSettings, currentWeek, getBlock, liftState } from "@/lib/blocks";
import { diffDays, label, today } from "@/lib/dates";
import { addLift } from "../../actions";

export const metadata = { title: "Strength block" };

export default async function BlockOverview({ params }: PageProps<"/strength/block/[blockId]">) {
  const { blockId } = await params;
  const b = await getBlock(Number(blockId));
  if (!b) notFound();
  const [sessions, s] = await Promise.all([blockSessions(b), blockSettings()]);
  const t = today();
  const cw = currentWeek(b);
  const when =
    cw === 0
      ? `Starts ${label(b.startDay, { weekday: "short", day: "numeric", month: "short" })} (in ${diffDays(t, b.startDay)} days)`
      : diffDays(b.startDay, t) >= b.weeks * 7
        ? `Finished · ${b.weeks} weeks`
        : `Week ${cw} of ${b.weeks}`;

  const items: Item[] = b.lifts.map((l) => {
    const st = liftState(b, l, sessions[l.id] ?? [], s);
    const ready = l.startE1RM != null && l.goalE1RM != null;
    const pct = st.changePct;
    return {
      id: l.id,
      name: l.name,
      line: ready
        ? `e1RM ${Math.round(st.current ?? 0)} kg${pct != null && st.sessions.length ? ` · ${pct >= 0 ? "+" : ""}${pct.toFixed(1)}% since W1` : ""}`
        : "Tap to set start and goal",
      sub: ready ? (st.status === "not started" ? "No logs yet" : st.status === "on plan" ? "On plan" : st.status === "ahead" ? "Ahead" : "Behind") : "Needs setup",
      goal: ready ? `Goal ${Math.round(l.goalE1RM!)} kg by W${l.goalWeek}` : "",
      status: ready ? st.status : "set up",
      spark: st.weekly.filter((x): x is number => x != null),
      badge: !!st.rec,
      href: ready ? `/strength/block/${b.id}/lift/${l.id}` : `/strength/block/${b.id}/lift/${l.id}/edit`,
    };
  });

  return (
    <Shell
      title={b.name}
      subtitle={when}
      action={
        <Link href={`/strength/block/${b.id}/edit`} className="pb-1 text-sm font-medium text-lime-400" aria-label="Edit block">
          ✎ Edit
        </Link>
      }
    >
      <LiftList key={b.lifts.map((l) => l.id).join()} blockId={b.id} items={items} />
      <form action={addLift} className="mt-3 flex gap-2">
        <input type="hidden" name="id" value={b.id} />
        <input name="name" placeholder="+ Add lift, e.g. Overhead Press" className="input" maxLength={80} required />
        <button className="btn-ghost shrink-0 px-4">Add</button>
      </form>
      <p className="mt-3 text-center text-xs text-zinc-500">Drag ⠿ to reorder. Swipe a lift left to remove it.</p>
      <p className="mt-6 text-center text-sm">
        <Link href="/strength?all=1" className="text-zinc-400 underline-offset-2 active:underline">All blocks</Link>
      </p>
    </Shell>
  );
}
