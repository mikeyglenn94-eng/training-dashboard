import { NextResponse, type NextRequest } from "next/server";
import { coachReady, currentChat, newChat, runCoach, visible, type CoachEvent, type Photo } from "@/lib/coach";
import { LIMIT_MESSAGE, takeCoachCredit } from "@/lib/limits";
import { runAs, uid } from "@/lib/user";

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_PHOTOS = 4;
const MAX_B64 = 4_000_000; // ~3 MB per photo (the app shrinks them first)

// Behind the login cookie (proxy.ts). Streams the reply as one JSON event per line.
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  if (!coachReady()) return NextResponse.json({ error: "Coach isn't set up yet." }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  if (body?.reset) {
    await newChat();
    return NextResponse.json({ ok: true });
  }
  const text = String(body?.text ?? "").trim().slice(0, 8000);
  const photos: Photo[] = (Array.isArray(body?.photos) ? body.photos : [])
    .filter((p: unknown): p is Photo => {
      const x = p as Photo;
      return !!x && TYPES.includes(x.media_type) && typeof x.data === "string" && x.data.length > 0 && x.data.length < MAX_B64;
    })
    .slice(0, MAX_PHOTOS);
  if (!text && !photos.length) return NextResponse.json({ error: "Empty message" }, { status: 400 });
  if (!(await takeCoachCredit())) return NextResponse.json({ error: LIMIT_MESSAGE }, { status: 429 });
  const me = await uid();

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: CoachEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      await runAs(me, () => runCoach(text, String(body?.page ?? "").slice(0, 300), emit, photos));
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
