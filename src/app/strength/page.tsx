import Shell from "@/components/Shell";
import BoardView from "@/components/board/BoardView";
import { boardActuals, currentBoard, endDay, getBoard, listBoards, weekOf } from "@/lib/board";
import { Templates } from "@/components/plan/PlanBoard";
import { listTemplates } from "@/lib/planner";
import { exerciseNames } from "@/lib/data";
import { label, today } from "@/lib/dates";

export const metadata = { title: "Block planner" };

export default async function BlockPlanner({ searchParams }: PageProps<"/strength">) {
  const { id } = await searchParams;
  const b = (id && (await getBoard(Number(id)))) || (await currentBoard());
  const [actuals, names, all, templates] = await Promise.all([boardActuals(b), exerciseNames(), listBoards(), listTemplates()]);
  const t = today();
  const week = weekOf(b, t);
  const fmt = (d: string) => label(d, { day: "numeric", month: "short" });
  const status = week < 1 ? `Starts ${fmt(b.startDay)}` : week > b.weeks ? `Finished ${fmt(endDay(b))}` : `Week ${week} of ${b.weeks}`;

  return (
    <Shell
      help="block"
      title="Block planner"
      subtitle={`${b.name} · ${status} · ${fmt(b.startDay)} – ${fmt(endDay(b))}`}
    >
      <BoardView
        board={b}
        actuals={actuals}
        week={week}
        names={names}
        boards={all.map((x) => ({ id: x.id, name: x.name, startDay: x.startDay, weeks: x.weeks }))}
      />
      <div className="mt-4">
        <Templates templates={templates} lifts={b.lifts.map((l) => ({ id: l.id, name: l.name }))} />
      </div>
    </Shell>
  );
}
