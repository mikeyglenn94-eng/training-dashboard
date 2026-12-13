/**
 * Who is using the app. Every query is scoped to one user (`user_id` on every table).
 *
 * In a page, server action or route handler the user comes from the login cookie. Work that runs
 * outside a request (the daily cron, the Claude connector, syncs finished after the response) is
 * wrapped in `runAs(id, fn)`, which takes precedence.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { cookies } from "next/headers";
import { COOKIE, readSessionToken } from "./auth";

/** The first account: Mikey. Owns the data from before accounts existed and the app's own keys. */
export const OWNER_ID = 1;

const als = new AsyncLocalStorage<number>();

export function runAs<T>(id: number, fn: () => Promise<T>): Promise<T> {
  return als.run(id, fn);
}

export class NotSignedIn extends Error {
  constructor() {
    super("Not signed in");
  }
}

/** The current user's id. Throws NotSignedIn if there is none. */
export async function uid(): Promise<number> {
  const id = als.getStore();
  if (id) return id;
  let token: string | undefined;
  try {
    token = (await cookies()).get(COOKIE)?.value;
  } catch {
    throw new NotSignedIn();
  }
  const fromCookie = token ? await readSessionToken(token) : null;
  if (!fromCookie) throw new NotSignedIn();
  return fromCookie;
}

export async function isOwner() {
  return (await uid()) === OWNER_ID;
}

/** Start `work` as the current user, so it keeps that user after the response (see `syncUpTo`). */
export async function asMe<T>(work: () => Promise<T>): Promise<Promise<T>> {
  const id = await uid();
  return runAs(id, work);
}

/** The current user's first name (for the coach's prompts). */
export async function myName(): Promise<string> {
  const { sql } = await import("./db");
  const [u] = await sql("SELECT name FROM users WHERE id = $1", [await uid()]);
  return (u?.name as string) || "the athlete";
}
