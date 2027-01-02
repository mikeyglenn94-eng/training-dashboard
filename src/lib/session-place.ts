/** Where a planned session will be done, and its highlight on the calendar. Safe in the browser. */
export const SESSION_PLACES = [
  { id: "home", label: "Home", card: "bg-sky-400/15 ring-1 ring-sky-400/50", on: "bg-sky-400 text-zinc-950", dot: "bg-sky-400" },
  { id: "third_space", label: "Third Space", card: "bg-fuchsia-400/15 ring-1 ring-fuchsia-400/50", on: "bg-fuchsia-400 text-zinc-950", dot: "bg-fuchsia-400" },
] as const;

export type SessionPlace = (typeof SESSION_PLACES)[number]["id"];

export const sessionPlace = (id: string | null | undefined) => SESSION_PLACES.find((p) => p.id === id) ?? null;
