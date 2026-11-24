import Link from "next/link";
import Shell from "@/components/Shell";
import StrengthForm from "@/components/StrengthForm";
import { exerciseNames, lastSets } from "@/lib/data";
import { today } from "@/lib/dates";

export const metadata = { title: "Log lifts" };

export default async function NewLift() {
  const [names, last] = await Promise.all([exerciseNames(), lastSets()]);
  return (
    <Shell title="Log lifts" action={<Link href="/lifts" className="text-sm text-zinc-400">Cancel</Link>}>
      <StrengthForm names={names} last={last} defaultDay={today()} />
    </Shell>
  );
}
