import { NextResponse, type NextRequest } from "next/server";
import { coachReady, currentChat, newChat, runCoach, visible, type CoachEvent } from "@/lib/coach";

// Behind the password cookie (proxy.ts). Streams the reply as one JSON event per line.
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  if (!coachReady()) return NextResponse.json({ error: "Coach isn't set up yet." }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  if (body?.reset) {
    await newChat();
    return NextResponse.json({ ok: true });
  }
  const text = String(body?.text ?? "").trim().slice(0, 8000);
  if (!text) return NextResponse.json({ error: "Empty message" }, { status: 400 });

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: CoachEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      await runCoach(text, String(body?.page ?? "").slice(0, 300), emit);
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}

/** The current conversation, for opening the chat panel. */
export async function GET() {
  if (!coachReady()) return NextResponse.json({ lines: [] });
  const chat = await currentChat();
  return NextResponse.json({ lines: visible(chat?.messages ?? []) });
}
