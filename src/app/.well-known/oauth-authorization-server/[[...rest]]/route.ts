import { NextResponse, type NextRequest } from "next/server";

// Not supported: the Claude connector uses a key, not sign-in. Logged so connection attempts are visible.
export function GET(req: NextRequest) {
  console.log(`[mcp] GET ${req.nextUrl.pathname.replace(/\/api\/mcp\/.+/, "/api/mcp/<key>")} ua=${req.headers.get("user-agent") ?? ""}`);
  return NextResponse.json({ error: "not_supported" }, { status: 404 });
}
