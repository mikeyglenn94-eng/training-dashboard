import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode, syncStrava } from "@/lib/strava";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const scope = req.nextUrl.searchParams.get("scope") ?? "";
  if (!code || !scope.includes("activity:read")) {
    return NextResponse.redirect(new URL("/settings?strava=denied", req.url));
  }
  try {
    await exchangeCode(code);
    await syncStrava();
  } catch (e) {
    console.error(e);
    return NextResponse.redirect(new URL("/settings?strava=error", req.url));
  }
  return NextResponse.redirect(new URL("/?strava=connected", req.url));
}
