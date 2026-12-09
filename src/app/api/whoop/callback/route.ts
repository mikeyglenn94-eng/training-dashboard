import { NextResponse, type NextRequest } from "next/server";
import { exchangeWhoopCode, syncWhoop } from "@/lib/whoop";

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const code = p.get("code");
  const state = p.get("state");
  const back = (r: string) => {
    const res = NextResponse.redirect(new URL(`/settings?whoop=${r}`, req.url));
    res.cookies.delete({ name: "whoop_state", path: "/api/whoop" });
    return res;
  };
  if (p.get("error") || !code) return back("denied");
  if (!state || state !== req.cookies.get("whoop_state")?.value) return back("error");
  try {
    await exchangeWhoopCode(code, new URL("/api/whoop/callback", req.url).toString());
  } catch (e) {
    console.error("[whoop connect]", e);
    return back("error");
  }
  try {
    await syncWhoop();
  } catch (e) {
    console.error("[whoop sync]", e);
  }
  return back("connected");
}
