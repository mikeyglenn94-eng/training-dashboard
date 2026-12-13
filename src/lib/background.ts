import { after } from "next/server";

/**
 * Wait for a sync for at most `ms`, then let the page render and finish the sync after the
 * response. A slow sync (e.g. a 6-month WHOOP re-fetch) can never stop a page loading.
 */
export async function syncUpTo(work: Promise<unknown>, ms = 2500) {
  const safe = work.catch((e) => console.error("[sync]", e));
  after(() => safe);
  await Promise.race([safe, new Promise((r) => setTimeout(r, ms))]);
}
