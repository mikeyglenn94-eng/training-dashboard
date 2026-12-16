import { after } from "next/server";
import { runAs, uid } from "./user";

/**
 * Wait for a sync for at most `ms`, then let the page render and finish the sync after the
 * response. A slow sync (e.g. a 6-month WHOOP re-fetch) can never stop a page loading.
 * The work runs as the signed-in user even after the response has gone.
 *
 * By default it doesn't wait at all: the page shows what's already saved straight away.
 * Returns true if the sync is still running, so the page can render <SyncRefresh /> to
 * pick up the new data when it lands.
 */
export async function syncUpTo(work: () => Promise<unknown>, ms = 150): Promise<boolean> {
  let me: number;
  try {
    me = await uid();
  } catch {
    return false;
  }
  let done = false;
  const safe = runAs(me, work)
    .catch((e) => console.error("[sync]", e))
    .finally(() => {
      done = true;
    });
  after(() => safe);
  await Promise.race([safe, new Promise((r) => setTimeout(r, ms))]);
  return !done;
}
