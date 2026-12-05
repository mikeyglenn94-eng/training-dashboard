import Shell from "@/components/Shell";
import CoachChat from "@/components/CoachChat";
import { coachReady, currentChat, garminReady, visible } from "@/lib/coach";

export const metadata = { title: "Coach" };

export default async function CoachPage() {
  const ready = coachReady();
  const chat = ready ? await currentChat() : null;
  return (
    <Shell title="Coach" subtitle={garminReady() ? "Your training and Garmin" : "Your training"}>
      {ready ? (
        <CoachChat initial={visible(chat?.messages ?? [])} />
      ) : (
        <div className="card text-zinc-300">The coach chat isn&apos;t switched on yet. It needs a Claude key adding in the app&apos;s settings.</div>
      )}
    </Shell>
  );
}
