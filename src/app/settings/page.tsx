import { headers } from "next/headers";
import Shell from "@/components/Shell";
import CopyField from "@/components/CopyField";
import {
  changePassword,
  clearStravaKeys,
  clearWhoopKeys,
  disconnectStrava,
  disconnectWhoopAction,
  logout,
  makeConnectorKey,
  newInviteCode,
  removeConnectorKey,
  saveNutritionGoalsAction,
  saveRunTarget,
  saveStravaKeys,
  saveWhoopKeys,
  syncNow,
  syncWhoopNow,
} from "../actions";
import { athleteDataReady } from "@/lib/athletedata";
import { nutritionGoals } from "@/lib/food";
import { getSetting, sql } from "@/lib/db";
import { TZ } from "@/lib/dates";
import { stravaKeys, stravaConnected } from "@/lib/strava";
import { whoopConnected, whoopKeys } from "@/lib/whoop";
import { OWNER_ID, uid } from "@/lib/user";
import { COACH_DAILY_LIMIT } from "@/lib/limits";

export const metadata = { title: "Settings" };

export default async function Settings({ searchParams }: PageProps<"/settings">) {
  const { strava, whoop, claude, pw, welcome, goals: goalsMsg } = await searchParams;
  const me = await uid();
  const owner = me === OWNER_ID;
  const [[user], sKeys, invite, mcpKey] = await Promise.all([
    sql("SELECT name, email FROM users WHERE id = $1", [me]),
    stravaKeys(),
    owner ? getSetting("invite_code") : null,
    getSetting("mcp_key"),
  ]);
  const [connected, last, count, target, wKeys, wConnected, wLast, wCount] = await Promise.all([
    stravaConnected(),
    getSetting("strava_last_sync"),
    sql("SELECT COUNT(*)::int AS n FROM activities WHERE user_id = $1", [await uid()]),
    getSetting("weekly_km_target"),
    whoopKeys(),
    whoopConnected(),
    getSetting("whoop_last_sync"),
    sql("SELECT COUNT(*)::int AS n FROM whoop_days WHERE user_id = $1", [await uid()]),
  ]);
  const goals = (await athleteDataReady()) ? ((await nutritionGoals()).at(-1) ?? { kcal: "", protein: "", carbs: "" }) : null;
  const when = (ms: string | null) =>
    ms ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: TZ }).format(new Date(Number(ms))) : "Never";
  const lastText = when(last);
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${host}`;

  return (
    <Shell help="settings" title="Settings">
      {welcome && (
        <section className="card mb-4 border border-lime-400/30">
          <h2 className="text-lg font-bold">Welcome, {user?.name}!</h2>
          <p className="mt-1 text-sm text-zinc-300">
            Your account is ready. Add sessions on the Schedule tab and log your lifts there. If you use Strava or WHOOP, connect them below so your runs, sleep and recovery come in by
            themselves. Both are optional.
          </p>
        </section>
      )}

      <h2 id="apps" className="label mb-2 mt-1 scroll-mt-4">Connected apps (optional)</h2>
      <section id="strava" className="card scroll-mt-4 space-y-3">
        <h2 className="label">Strava</h2>
        {strava === "denied" && <p className="text-sm text-rose-400">Strava access was not granted. Tick the box to share activities and try again.</p>}
        {strava === "error" && <p className="text-sm text-rose-400">Something went wrong connecting to Strava. Check the Authorization Callback Domain in your Strava app is exactly the one below, then try again.</p>}
        {strava === "missing" && <p className="text-sm text-rose-400">Paste both the Client ID (a number) and the Client Secret.</p>}
        {strava === "nokeys" && <p className="text-sm text-rose-400">Add your Strava app&apos;s keys first (steps below).</p>}
        {connected ? (
          <>
            <p>
              <span className="text-lime-400">Connected.</span>{" "}
              <span className="text-zinc-400">{count[0]?.n ?? 0} activities. Last checked {lastText}.</span>
            </p>
            <form action={syncNow}><button className="btn-ghost w-full">Check for new activities</button></form>
            <form action={disconnectStrava}><button className="w-full py-2 text-sm text-zinc-500">Disconnect Strava</button></form>
          </>
        ) : sKeys ? (
          <>
            {strava === "keys" && <p className="text-sm text-lime-400">Keys saved. Last step:</p>}
            <p className="text-sm text-zinc-400">Tap Connect, sign in to Strava if asked, then tap Authorize.</p>
            <a href="/api/strava/connect" className="btn-primary w-full bg-orange-500 text-white">Connect with Strava</a>
            <form action={clearStravaKeys}><button className="w-full py-2 text-sm text-zinc-500">Start again with new keys</button></form>
          </>
        ) : (
          <>
            <p className="text-sm text-zinc-400">
              Pulls in your runs, rides and other activities by themselves (Garmin, Apple Watch, Coros and so on all work through Strava). One-time setup, about 5 minutes,
              easiest on a computer:
            </p>
            <ol className="list-decimal space-y-2 pl-5 text-[15px] text-zinc-300">
              <li>
                Open{" "}
                <a href="https://www.strava.com/settings/api" target="_blank" rel="noreferrer" className="text-lime-400 underline">
                  strava.com/settings/api
                </a>{" "}
                and sign in with your normal Strava login.
              </li>
              <li>
                Fill in: Application Name <span className="text-zinc-100">Training app</span>, Category <span className="text-zinc-100">Training</span>, and the Website and
                Authorization Callback Domain below (copy them exactly). Tick the box to agree and tap Create.
              </li>
              <li>If it asks for an app icon, upload any picture (a photo is fine).</li>
              <li>On the next page, copy the Client ID and the Client Secret (tap &quot;show&quot; first) into the boxes below and tap Save.</li>
            </ol>
            <CopyField label="Website" value={origin} />
            <CopyField label="Authorization Callback Domain" value={host} />
            <form action={saveStravaKeys} className="space-y-2 pt-1">
              <input name="client_id" placeholder="Client ID (a number)" inputMode="numeric" autoComplete="off" className="input" />
              <input name="client_secret" type="password" placeholder="Client Secret" autoComplete="off" className="input" />
              <button className="btn-primary w-full">Save</button>
            </form>
          </>
        )}
      </section>

      <section id="whoop" className="card mt-4 scroll-mt-4 space-y-3">
        <h2 className="label">WHOOP</h2>
        {whoop === "denied" && <p className="text-sm text-rose-400">WHOOP access was not given. Try again and tap Allow.</p>}
        {whoop === "error" && <p className="text-sm text-rose-400">Something went wrong connecting to WHOOP. Check the Redirect URL in your WHOOP app matches the one below, then try again.</p>}
        {whoop === "missing" && <p className="text-sm text-rose-400">Paste both the Client ID and the Client Secret.</p>}
        {whoop === "connected" && <p className="text-sm text-lime-400">WHOOP connected. Your recovery is on the Home screen.</p>}
        {whoop === "nokeys" && <p className="text-sm text-rose-400">Add your WHOOP app&apos;s keys first (steps below).</p>}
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


      <section id="claude" className="card mt-4 scroll-mt-4 space-y-3">
        <h2 className="label">Your AI assistant: Claude or ChatGPT (optional)</h2>
        <p className="text-sm text-zinc-400">
          Lets the Claude or ChatGPT app read and change your plan and log your lifts by chat, e.g. &quot;add my coach&apos;s plan for next week&quot;.
        </p>
        {owner && !mcpKey && <p className="text-sm text-zinc-300">Your Claude is already set up. To use ChatGPT too, make a link.</p>}
        {mcpKey ? (
          <>
            {claude === "new" && <p className="text-sm text-lime-400">Done. Now add it to your assistant:</p>}
            <CopyField label="Your private link (don't share it: it opens your training data)" value={`${origin}/api/mcp/${mcpKey}`} />
            <p className="pt-1 text-sm font-semibold text-zinc-200">Claude</p>
            <ol className="list-decimal space-y-2 pl-5 text-[15px] text-zinc-300">
              <li>In the Claude app or claude.ai, open Settings, then Connectors, then Add custom connector.</li>
              <li>
                Name it <span className="text-zinc-100">Training app</span> and paste your link as the URL. If it asks how to sign in, pick{" "}
                <span className="text-zinc-100">No sign in</span>.
              </li>
              <li>Start a new chat and ask &quot;what&apos;s on my schedule this week?&quot;</li>
            </ol>
            <p className="pt-1 text-sm font-semibold text-zinc-200">ChatGPT (paid plans, easiest on chatgpt.com on a computer)</p>
            <ol className="list-decimal space-y-2 pl-5 text-[15px] text-zinc-300">
              <li>
                Open Settings, then Apps (or Connectors). If you see <span className="text-zinc-100">Advanced</span>, switch on{" "}
                <span className="text-zinc-100">Developer mode</span>.
              </li>
              <li>
                Tap Create (or Add custom MCP server). Name it <span className="text-zinc-100">Training app</span>, paste your link as the server URL, choose{" "}
                <span className="text-zinc-100">No authentication</span>, tick that you trust it, and tap Create.
              </li>
              <li>In a new chat, tap +, pick Training app (under Developer mode if shown), and ask &quot;what&apos;s on my schedule this week?&quot;</li>
            </ol>
            <p className="text-xs text-zinc-500">
              ChatGPT moves these buttons around now and then. On some plans it can only read your training, not change it.
            </p>
            <form action={removeConnectorKey}>
              <button className="w-full py-2 text-sm text-zinc-500">Turn this link off</button>
            </form>
          </>
        ) : (
          <form action={makeConnectorKey}>
            <button className="btn-ghost w-full">Make my link</button>
          </form>
        )}
      </section>

      <section className="card mt-4 space-y-3">
        <h2 className="label">Weekly running target</h2>
        <p className="text-sm text-zinc-400">
          Your target each week is your planned runs added up. This is only used for weeks with no planned distances, like after the last week your coach has written.
        </p>
        <form action={saveRunTarget} className="flex gap-2">
          <input name="km" inputMode="decimal" defaultValue={target ?? ""} placeholder="None" className="input" />
          <span className="self-center text-zinc-400">km</span>
          <button className="btn-primary px-5">Save</button>
        </form>
      </section>

      {goals && (
        <section id="nutrition" className="card mt-4 scroll-mt-4 space-y-3">
          <h2 className="label">Daily nutrition goals</h2>
          <p className="text-sm text-zinc-400">
            Copy these from MyFitnessPal (More, then Goals). Your nutrition score compares each day with them. New goals count from today, so earlier days keep their score.
          </p>
          <form action={saveNutritionGoalsAction} className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {([["kcal", "Calories"], ["protein", "Protein (g)"], ["carbs", "Carbs (g)"]] as const).map(([k, name]) => (
                <label key={k} className="text-xs text-zinc-400">
                  {name}
                  <input name={k} inputMode="numeric" required defaultValue={goals[k]} className="input mt-1" />
                </label>
              ))}
            </div>
            <button className="btn-primary w-full">Save goals</button>
          </form>
          {goalsMsg === "saved" && <p className="text-sm text-lime-400">Saved.</p>}
          {goalsMsg === "check" && <p className="text-sm text-rose-400">Those don&apos;t look right. Check all three numbers and try again.</p>}
        </section>
      )}

      {owner && (
        <section className="card mt-4 space-y-3">
          <h2 className="label">Invite people</h2>
          <p className="text-sm text-zinc-400">
            Send someone the sign-up link and the code. Each person gets their own private account. Their coach chat is capped at {COACH_DAILY_LIMIT} messages a day,
            which come out of your Claude credit.
          </p>
          {invite ? (
            <>
              <CopyField label="Sign-up link" value={`${origin}/signup`} />
              <CopyField label="Invite code" value={invite} />
              <form action={newInviteCode}>
                <button className="w-full py-2 text-sm text-zinc-500">Make a new code (the old one stops working)</button>
              </form>
            </>
          ) : (
            <form action={newInviteCode}>
              <button className="btn-primary w-full">Make an invite code</button>
            </form>
          )}
        </section>
      )}

      <section id="account" className="card mt-4 scroll-mt-4 space-y-3">
        <h2 className="label">Your account</h2>
        <p className="text-[15px]">
          {user?.name} <span className="text-zinc-400">· {user?.email}</span>
        </p>
        {pw === "changed" && <p className="text-sm text-lime-400">Password changed.</p>}
        {pw === "wrong" && <p className="text-sm text-rose-400">Your current password isn&apos;t right.</p>}
        {pw === "short" && <p className="text-sm text-rose-400">Use a new password of at least 8 characters.</p>}
        <details>
          <summary className="cursor-pointer text-sm text-zinc-300">Change password</summary>
          <form action={changePassword} className="mt-2 space-y-2">
            <input name="current" type="password" autoComplete="current-password" placeholder="Current password" className="input" required />
            <input name="next" type="password" autoComplete="new-password" minLength={8} placeholder="New password (8+ characters)" className="input" required />
            <button className="btn-primary w-full">Change password</button>
          </form>
        </details>
        <form action={logout}>
          <button className="btn-ghost w-full">Sign out</button>
        </form>
      </section>
    </Shell>
  );
}
