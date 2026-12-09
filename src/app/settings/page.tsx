import { headers } from "next/headers";
import Shell from "@/components/Shell";
import CopyField from "@/components/CopyField";
import { clearWhoopKeys, disconnectStrava, disconnectWhoopAction, logout, saveRunTarget, saveWhoopKeys, syncNow, syncWhoopNow } from "../actions";
import { getSetting, sql } from "@/lib/db";
import { TZ } from "@/lib/dates";
import { stravaConfigured, stravaConnected } from "@/lib/strava";
import { whoopConnected, whoopKeys } from "@/lib/whoop";

export const metadata = { title: "Settings" };

export default async function Settings({ searchParams }: PageProps<"/settings">) {
  const { strava, whoop } = await searchParams;
  const [connected, last, count, target, wKeys, wConnected, wLast, wCount] = await Promise.all([
    stravaConnected(),
    getSetting("strava_last_sync"),
    sql("SELECT COUNT(*)::int AS n FROM activities"),
    getSetting("weekly_km_target"),
    whoopKeys(),
    whoopConnected(),
    getSetting("whoop_last_sync"),
    sql("SELECT COUNT(*)::int AS n FROM whoop_days"),
  ]);
  const when = (ms: string | null) =>
    ms ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: TZ }).format(new Date(Number(ms))) : "Never";
  const lastText = when(last);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;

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
        <h2 className="label">WHOOP</h2>
        {whoop === "denied" && <p className="text-sm text-rose-400">WHOOP access was not given. Try again and tap Allow.</p>}
        {whoop === "error" && <p className="text-sm text-rose-400">Something went wrong connecting to WHOOP. Check the Redirect URL in your WHOOP app matches the one below, then try again.</p>}
        {whoop === "missing" && <p className="text-sm text-rose-400">Paste both the Client ID and the Client Secret.</p>}
        {whoop === "connected" && <p className="text-sm text-lime-400">WHOOP connected. Your recovery is on the Home screen.</p>}
        {wConnected ? (
          <>
            <p>
              <span className="text-lime-400">Connected.</span>{" "}
              <span className="text-zinc-400">{wCount[0]?.n ?? 0} days. Last checked {when(wLast)}.</span>
            </p>
            <form action={syncWhoopNow}><button className="btn-ghost w-full">Check for new WHOOP data</button></form>
            <form action={disconnectWhoopAction}><button className="w-full py-2 text-sm text-zinc-500">Disconnect WHOOP</button></form>
          </>
        ) : wKeys ? (
          <>
            {whoop === "keys" && <p className="text-sm text-lime-400">Keys saved. Last step:</p>}
            <p className="text-sm text-zinc-400">Tap Connect, sign in to WHOOP if asked, then tap Allow.</p>
            <a href="/api/whoop/connect" className="btn-primary w-full">Connect WHOOP</a>
            <form action={clearWhoopKeys}><button className="w-full py-2 text-sm text-zinc-500">Start again with new keys</button></form>
          </>
        ) : (
          <>
            <p className="text-sm text-zinc-400">Bring in your recovery, HRV, sleep and strain. One-time setup, about 5 minutes:</p>
            <ol className="list-decimal space-y-2 pl-5 text-[15px] text-zinc-300">
              <li>
                Open{" "}
                <a href="https://developer-dashboard.whoop.com" target="_blank" rel="noreferrer" className="text-lime-400 underline">
                  developer-dashboard.whoop.com
                </a>{" "}
                and sign in with your normal WHOOP login.
              </li>
              <li>If it asks you to make a Team, give it any name and tap Create Team.</li>
              <li>Tap Create App and fill in: App name <span className="text-zinc-100">Training app</span>, your email as the contact, and the two links below.</li>
              <li>Tick every scope box (all the &quot;read&quot; ones), then tap Create.</li>
              <li>Copy the Client ID and Client Secret it shows you into the boxes below and tap Save.</li>
            </ol>
            <CopyField label="Privacy policy URL" value={`${origin}/privacy`} />
            <CopyField label="Redirect URL" value={`${origin}/api/whoop/callback`} />
            <form action={saveWhoopKeys} className="space-y-2 pt-1">
              <input name="client_id" placeholder="Client ID" autoComplete="off" autoCapitalize="off" spellCheck={false} className="input" />
              <input name="client_secret" type="password" placeholder="Client Secret" autoComplete="off" className="input" />
              <button className="btn-primary w-full">Save</button>
            </form>
          </>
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
