import { NextResponse, type NextRequest } from "next/server";
import { stravaKeys } from "@/lib/strava";

/** Send the person to Strava to approve their own Strava app. `state` is checked on the way back. */
export async function GET(req: NextRequest) {
  const keys = await stravaKeys();
  if (!keys) return NextResponse.redirect(new URL("/settings?strava=nokeys#strava", req.url));
  const state = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  const url = new URL("https://www.strava.com/oauth/authorize");
  url.searchParams.set("client_id", keys.id);
  url.searchParams.set("redirect_uri", new URL("/api/strava/callback", req.url).toString());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("approval_prompt", "auto");
  url.searchParams.set("scope", "read,activity:read_all");
  url.searchParams.set("state", state);
  const res = NextResponse.redirect(url);
  res.cookies.set("strava_state", state, { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", maxAge: 600, path: "/api/strava" });
  return res;
}
