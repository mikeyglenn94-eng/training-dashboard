"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Shown while a Strava/WHOOP sync is still running after the page was sent (see syncUpTo).
 * Refreshes the page a few seconds later so the new data appears without a reload. Once the
 * sync has finished the page no longer renders this, so it stops.
 */
export default function SyncRefresh() {
  const router = useRouter();
  useEffect(() => {
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      router.refresh();
      if (tries >= 4) clearInterval(timer);
    }, 4000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
