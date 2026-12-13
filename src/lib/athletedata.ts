/**
 * Reads from AthleteData (which holds Mikey's Garmin data) by calling its MCP server directly:
 * one stateless JSON-RPC tools/call per request, answered as JSON or a short SSE stream.
 * Key: ATHLETEDATA_KEY (Vercel env, sensitive). This is separate from Garmin in the Coach chat
 * (ATHLETEDATA_MCP_URL + ATHLETEDATA_TOKEN), which stays off unless those are set.
 */
import { isOwner } from "./user";
const URL = "https://mcp.athletedata.health/mcp";

/** The Garmin scale (through AthleteData) is the owner's own key, so only the owner has weight data. */
export async function athleteDataReady() {
  return !!process.env.ATHLETEDATA_KEY && (await isOwner());
}

export async function callAthleteData<T = unknown>(name: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${process.env.ATHLETEDATA_KEY}`,
      "MCP-Protocol-Version": "2025-06-18",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`AthleteData ${res.status}`);
  const raw = await res.text();
  // SSE: take the data line that carries the JSON-RPC reply.
  const body = (res.headers.get("content-type") ?? "").includes("event-stream")
    ? raw
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .map((l) => {
          try {
            return JSON.parse(l);
          } catch {
            return null;
          }
        })
        .find((m) => m && ("result" in m || "error" in m))
    : JSON.parse(raw);
  if (!body) throw new Error("AthleteData: empty reply");
  if (body.error) throw new Error(`AthleteData: ${body.error.message}`);
  const text = body.result?.content?.find((c: { type: string }) => c.type === "text")?.text ?? "";
  if (body.result?.isError) throw new Error(`AthleteData ${name}: ${text.slice(0, 200)}`);
  return JSON.parse(text) as T;
}
