import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { getGoals, saveReview, trainingDigest } from "@/lib/insights";
import { coachReady } from "@/lib/coach";
import { LIMIT_MESSAGE, takeCoachCredit } from "@/lib/limits";
import { myName, runAs, uid } from "@/lib/user";

// Behind the login cookie (proxy.ts). Writes the "last 4 weeks" review, streamed as plain text.
export const maxDuration = 300;

const system = (name: string) => `You are an experienced hybrid coach (running and strength) writing a short review for ${name}, who reads it on their phone in their training app.
Use only the facts given. Be specific with numbers and dates. Be direct and encouraging without fluff.

Write exactly three short sections, each starting with a bold title on its own line:
**Last 4 weeks** - 2-3 sentences on volume, consistency and how it's trending.
**Patterns** - 2-4 bullet points ("- "): anything notable such as run volume trend, long run, easy vs hard balance, plan completion, missed session types, lifts moving up or stalling, and how their time splits between running and lifting.
**Focus** - 2-4 bullet points of concrete next steps.

If they have goals, orient everything toward them: say plainly whether their current training matches what the goals need, and call out mismatches (for example a lot of time on upper-body hypertrophy while chasing a fast half marathon, or no long runs). If there are no goals, give general advice and suggest setting goals.
Keep it under 220 words. No tables, no italics, no headings other than the three bold titles. Note briefly if data is thin (e.g. lifting time is estimated from sets).`;

export async function POST() {
  if (!coachReady()) return NextResponse.json({ error: "Claude isn't set up yet." }, { status: 503 });
  if (!(await takeCoachCredit())) return NextResponse.json({ error: LIMIT_MESSAGE }, { status: 429 });
  const [digest, goals, name, me] = await Promise.all([trainingDigest(), getGoals(), myName(), uid()]);
  const client = new Anthropic();
  const enc = new TextEncoder();

  const body = new ReadableStream({
    async start(controller) {
      let text = "";
      try {
        const stream = client.beta.messages.stream({
          model: "claude-opus-5-5",
          max_tokens: 8000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort: "high" },
          system: system(name),
          messages: [{ role: "user", content: `Here is my training data.\n\n${digest}\n\nWrite my review.` }],
        });
        stream.on("text", (v) => {
          text += v;
          controller.enqueue(enc.encode(v));
        });
        const msg = await stream.finalMessage();
        if (msg.stop_reason === "refusal" || !text.trim()) throw new Error("No review came back.");
        await runAs(me, () => saveReview({ text, at: new Date().toISOString(), goals }));
      } catch (e) {
        console.error("[insights]", e);
        controller.enqueue(enc.encode("\n\n[[error]]"));
      }
      controller.close();
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
