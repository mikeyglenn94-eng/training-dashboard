import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { checkinDigest, checkinFacts, getCheckinNote, saveCheckinNote, type CheckinKind } from "@/lib/checkin";
import { diffDays, isDay, today, weekStart } from "@/lib/dates";
import { coachReady } from "@/lib/coach";
import { getGoals } from "@/lib/insights";
import { myName } from "@/lib/user";

// Behind the password cookie (proxy.ts). Returns today's coach note for the Home check-in, writing it once.
export const maxDuration = 120;

const system = (name: string) => `You are ${name}'s running and strength coach. They read this note on their phone at the top of their training app, above the week's numbers, which they can already see.
Write 2 or 3 short sentences, under 60 words in total, in plain everyday words (no jargon, no abbreviations like RPE or TSB).
Use only the facts given and be specific. Don't just repeat the numbers: say what they mean.
For a mid-week check: say how the week is going and give one concrete suggestion for the rest of the week (for example ease off if recovery is low, or how to fit in a missed session without cramming).
For a weekly wrap-up: say what went well, what slipped, and one thing to focus on next week.
Only sessions listed as "Missed" were missed. Sessions still to come (including today's) are not missed and must not be called missed, skipped or not done: at most mention them as still to do.
If they have goals, tie it to them. Warm and direct, no fluff, no headings, no bullet points, no emoji.`;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { kind?: unknown; week?: unknown };
  const kind: CheckinKind | null = body.kind === "mid" || body.kind === "wrap" ? body.kind : null;
  const week = isDay(body.week) ? body.week : null;
  // Only this week or last week, given by its Monday.
  if (!kind || !week || weekStart(week) !== week || diffDays(week, weekStart(today())) > 7 || week > today()) return NextResponse.json({ note: null });
  const c = { kind, week };
  const cached = await getCheckinNote(c.kind, c.week);
  if (cached) return NextResponse.json({ note: cached });
  if (!coachReady()) return NextResponse.json({ note: null });

  const [facts, goals] = await Promise.all([checkinFacts(c.kind, c.week), getGoals()]);
  try {
    const client = new Anthropic();
    const msg = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium" },
      system: system(await myName()),
      messages: [
        {
          role: "user",
          content: `${goals.length ? `My goals: ${goals.join("; ")}.\n\n` : ""}${checkinDigest(facts)}\n\nWrite my ${c.kind === "wrap" ? "weekly wrap-up" : "mid-week check"} note.`,
        },
      ],
    });
    if (msg.stop_reason === "refusal") return NextResponse.json({ note: null });
    const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    if (!text) return NextResponse.json({ note: null });
    await saveCheckinNote(c.kind, c.week, text);
    return NextResponse.json({ note: text });
  } catch (e) {
    console.error("[checkin]", e);
    return NextResponse.json({ note: null }, { status: 502 });
  }
}
