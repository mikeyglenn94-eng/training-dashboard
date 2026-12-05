import type { NextRequest } from "next/server";
import { answer } from "../route";

// Same connector with the key in the address, for Claude's "No sign-in" option:
// https://training-dashboard-black.vercel.app/api/mcp/<MCP_KEY>
export async function POST(req: NextRequest, ctx: RouteContext<"/api/mcp/[key]">) {
  const { key } = await ctx.params;
  return answer(req, key);
}

export { GET, DELETE } from "../route";
