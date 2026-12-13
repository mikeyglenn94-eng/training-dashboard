import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * next/link without prefetching. Every page here is rendered fresh per request (and checks
 * Strava/WHOOP), and on a computer Next.js prefetches each link when it scrolls into view and
 * again on hover: on the Schedule that was dozens of full page renders a second, which slowed the
 * app to a halt for everyone on the account (Dec 2026). Pages load on tap instead.
 */
export default function Link({ prefetch = false, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...props} />;
}
