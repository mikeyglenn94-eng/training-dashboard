import { NextResponse, type NextRequest } from "next/server";
import { WHOOP, WHOOP_SCOPES, whoopKeys } from "@/lib/whoop";

/** Send Mikey to WHOOP to approve the app. `state` is checked on the way back. */
export async function GET(req: NextRequest) {
  const keys = await whoopKeys();
  if (!keys) return NextResponse.redirect(new URL("/settings?whoop=nokeys", req.url));
  const state = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  const url = new URL(`${WHOOP}/oauth/oauth2/auth`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", keys.id);
  url.searchParams.set("redirect_uri", new URL("/api/whoop/callback", req.url).toString());
  url.searchParams.set("scope", WHOOP_SCOPES);
  url.searchParams.set("state", state);
  const res = NextResponse.redirect(url);
  res.cookies.set("whoop_state", state, { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", maxAge: 600, path: "/api/whoop" });
  return res;
}
