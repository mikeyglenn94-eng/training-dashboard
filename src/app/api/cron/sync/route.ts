import { NextResponse, type NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { stravaConnected, syncStrava } from "@/lib/strava";
import { syncBody } from "@/lib/body";
import { syncFood } from "@/lib/food";
import { syncWhoop, whoopConnected } from "@/lib/whoop";
import { runAs } from "@/lib/user";

export const maxDuration = 300;

// Called once a day by Vercel Cron (see vercel.json). Syncs every account in turn.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const users = await sql("SELECT id FROM users ORDER BY id");
  const out: Record<string, unknown> = {};
  for (const { id } of users) {
    out[id] = await runAs(Number(id), async () => {
      const body = await syncBody(true).catch((e) => (console.error("[body sync]", e), -1));
      const food = await syncFood().catch((e) => (console.error("[food sync]", e), -1));
      const whoop = (await whoopConnected()) ? await syncWhoop().catch((e) => (console.error("[whoop sync]", e), -1)) : "not connected";
      const strava = (await stravaConnected()) ? await syncStrava().catch((e) => (console.error("[strava sync]", e), -1)) : "not connected";
      return { strava, body, food, whoop };
    });
  }
  return NextResponse.json(out);
}
