import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/auth";
import { handleRpc } from "@/lib/mcp";

// The Claude connector (MCP over Streamable HTTP, stateless). Protected by MCP_KEY, sent either as
// "Authorization: Bearer <key>" or in the address (/api/mcp/<key>, see [key]/route.ts) for Claude's
// "No sign-in" option. Not behind the password cookie (see proxy.ts).

export function authorised(req: NextRequest, pathKey?: string) {
  const key = process.env.MCP_KEY;
  const sent = pathKey ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  return !!key && key.length >= 24 && !!sent && safeEqual(sent, key);
}

export async function POST(req: NextRequest) {
  return answer(req);
}

export async function answer(req: NextRequest, pathKey?: string) {
  const ok = authorised(req, pathKey);
  // One line per request (never the key) so connection problems can be seen in the Vercel logs.
  console.log(
    `[mcp] ${req.method} ${pathKey ? "/api/mcp/<key>" : "/api/mcp"} auth=${ok ? "ok" : pathKey ? "bad-key-in-url" : req.headers.get("authorization") ? "bad-header" : "none"} ua=${req.headers.get("user-agent") ?? ""}`,
  );
  if (!ok) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  if (Array.isArray(body)) {
    const replies = (await Promise.all(body.map((m) => handleRpc(m)))).filter(Boolean);
    return replies.length ? NextResponse.json(replies) : new NextResponse(null, { status: 202 });
  }
  const reply = await handleRpc(body as Parameters<typeof handleRpc>[0]);
  return reply ? NextResponse.json(reply) : new NextResponse(null, { status: 202 });
}

// No server-to-client stream or sessions: every request stands alone.
export function GET(req: NextRequest) {
  console.log(`[mcp] GET ${req.nextUrl.pathname.replace(/\/api\/mcp\/.+/, "/api/mcp/<key>")} ua=${req.headers.get("user-agent") ?? ""}`);
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
export function DELETE() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
