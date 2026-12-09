import Shell from "@/components/Shell";
import { disconnectStrava, logout, saveRunTarget, syncNow } from "../actions";
import { getSetting, sql } from "@/lib/db";
import { TZ } from "@/lib/dates";
import { stravaConfigured, stravaConnected } from "@/lib/strava";

export const metadata = { title: "Settings" };

export default async function Settings({ searchParams }: PageProps<"/settings">) {
  const { strava } = await searchParams;
  const [connected, last, count, target] = await Promise.all([
    stravaConnected(),
    getSetting("strava_last_sync"),
    sql("SELECT COUNT(*)::int AS n FROM activities"),
    getSetting("weekly_km_target"),
  ]);
  const lastText = last
    ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: TZ }).format(new Date(Number(last)))
    : "Never";

  return (
    <Shell help="settings" title="Settings">
      <section className="card space-y-3">
        <h2 className="label">Strava</h2>
        {strava === "denied" && <p className="text-sm text-rose-400">Strava access was not granted. Tick the box to share activities and try again.</p>}
        {strava === "error" && <p className="text-sm text-rose-400">Something went wrong connecting to Strava. Please try again.</p>}
        {!stravaConfigured() ? (
          <p className="text-zinc-400">Strava keys have not been added to the app yet.</p>
        ) : connected ? (
          <>
            <p>
              <span className="text-lime-400">Connected.</span>{" "}
              <span className="text-zinc-400">{count[0]?.n ?? 0} activities. Last checked {lastText}.</span>
            </p>
            <form action={syncNow}><button className="btn-ghost w-full">Check for new activities</button></form>
            <form action={disconnectStrava}><button className="w-full py-2 text-sm text-zinc-500">Disconnect Strava</button></form>
          </>
        ) : (
          <a href="/api/strava/connect" className="btn-primary w-full bg-orange-500 text-white">Connect with Strava</a>
        )}
      </section>

      <section className="card mt-4 space-y-3">
        <h2 className="label">Weekly running target</h2>
        <p className="text-sm text-zinc-400">
          Leave empty to use the distance from your planned runs each week.
        </p>
        <form action={saveRunTarget} className="flex gap-2">
          <input name="km" inputMode="decimal" defaultValue={target ?? ""} placeholder="From my plan" className="input" />
          <span className="self-center text-zinc-400">km</span>
          <button className="btn-primary px-5">Save</button>
        </form>
      </section>

      <form action={logout} className="mt-4">
        <button className="btn-ghost w-full">Sign out</button>
      </form>
    </Shell>
  );
}
