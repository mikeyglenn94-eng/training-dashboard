import { NextResponse, type NextRequest } from "next/server";

export function GET(req: NextRequest) {
  const url = new URL("https://www.strava.com/oauth/authorize");
  url.searchParams.set("client_id", process.env.STRAVA_CLIENT_ID ?? "");
  url.searchParams.set("redirect_uri", new URL("/api/strava/callback", req.url).toString());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("approval_prompt", "auto");
  url.searchParams.set("scope", "read,activity:read_all");
  return NextResponse.redirect(url);
}
