import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, readSessionToken } from "@/lib/auth";

export async function proxy(req: NextRequest) {
  const cookie = req.cookies.get(COOKIE)?.value ?? "";
  if (cookie && (await readSessionToken(cookie))) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = {
  // Everything except the login, sign-up and privacy pages, the scheduled sync, the Claude connector (own key), Next internals and app icons.
  matcher: [
    "/((?!login|signup|privacy|api/cron|api/mcp|\.well-known|_next/static|_next/image|favicon.ico|icon|apple-icon|manifest.webmanifest).*)",
  ],
};
