import { NextResponse, type NextRequest } from "next/server";
import { stravaConnected, syncStrava } from "@/lib/strava";
import { syncBody } from "@/lib/body";
import { syncWhoop, whoopConnected } from "@/lib/whoop";

// Called once a day by Vercel Cron (see vercel.json).
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await syncBody(true).catch((e) => (console.error("[body sync]", e), -1));
  const whoop = (await whoopConnected()) ? await syncWhoop().catch((e) => (console.error("[whoop sync]", e), -1)) : "not connected";
  if (!(await stravaConnected())) return NextResponse.json({ skipped: "strava not connected", body, whoop });
  const saved = await syncStrava();
  return NextResponse.json({ saved, body, whoop });
}
