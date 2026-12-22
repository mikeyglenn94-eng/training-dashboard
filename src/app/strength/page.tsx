import Shell from "@/components/Shell";
import Link from "@/components/AppLink";
import BoardView from "@/components/board/BoardView";
import { boardActuals, currentBoard, endDay, getBoard, listBoards, weekOf } from "@/lib/board";
import { exerciseNames } from "@/lib/data";
import { label, today } from "@/lib/dates";

export const metadata = { title: "Block planner" };

export default async function BlockPlanner({ searchParams }: PageProps<"/strength">) {
  const { id } = await searchParams;
  const b = (id && (await getBoard(Number(id)))) || (await currentBoard());
  const [actuals, names, all] = await Promise.all([boardActuals(b), exerciseNames(), listBoards()]);
  const t = today();
  const week = weekOf(b, t);
  const fmt = (d: string) => label(d, { day: "numeric", month: "short" });
  const status = week < 1 ? `Starts ${fmt(b.startDay)}` : week > b.weeks ? `Finished ${fmt(endDay(b))}` : `Week ${week} of ${b.weeks}`;

  return (
    <Shell
      help="block"
      title="Block planner"
      subtitle={`${b.name} · ${status} · ${fmt(b.startDay)} – ${fmt(endDay(b))}`}
      action={<Link href="/plan" className="pb-1 text-sm font-medium text-lime-400">Plan next week ›</Link>}
    >
      <BoardView
        board={b}
        actuals={actuals}
        week={week}
        names={names}
        boards={all.map((x) => ({ id: x.id, name: x.name, startDay: x.startDay, weeks: x.weeks }))}
      />
    </Shell>
  );
}
