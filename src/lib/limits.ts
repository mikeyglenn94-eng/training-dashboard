import { getSetting, setSetting } from "./db";
import { today } from "./dates";
import { isOwner } from "./user";

/** Messages to the coach (chat and the 4-week review) per day for everyone but the owner, who pays for them. */
export const COACH_DAILY_LIMIT = 20;

/** Use one coach message. False when today's allowance is used up. */
export async function takeCoachCredit(): Promise<boolean> {
  if (await isOwner()) return true;
  const key = `coach_used:${today()}`;
  const used = Number((await getSetting(key)) ?? 0);
  if (used >= COACH_DAILY_LIMIT) return false;
  await setSetting(key, String(used + 1));
  return true;
}

export const LIMIT_MESSAGE = `That's your ${COACH_DAILY_LIMIT} coach messages for today. It resets at midnight.`;
