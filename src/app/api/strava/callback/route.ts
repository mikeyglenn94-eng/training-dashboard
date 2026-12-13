import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode, syncStrava } from "@/lib/strava";

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const code = p.get("code");
  const scope = p.get("scope") ?? "";
  const back = (path: string) => {
    const res = NextResponse.redirect(new URL(path, req.url));
    res.cookies.delete({ name: "strava_state", path: "/api/strava" });
    return res;
  };
  if (!code || !scope.includes("activity:read")) return back("/settings?strava=denied#strava");
  if (p.get("state") !== req.cookies.get("strava_state")?.value) return back("/settings?strava=error#strava");
  try {
    await exchangeCode(code);
  } catch (e) {
    console.error(e);
    return back("/settings?strava=error#strava");
  }
  try {
    await syncStrava();
  } catch (e) {
    console.error("[strava sync]", e);
  }
  return back("/?strava=connected");
}
