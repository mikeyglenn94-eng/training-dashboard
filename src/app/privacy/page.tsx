export const metadata = { title: "Privacy" };

/** Public: WHOOP (and Strava) ask apps for a privacy policy link. */
export default function Privacy() {
  return (
    <main className="mx-auto max-w-lg space-y-4 p-6 text-[15px] leading-relaxed text-zinc-300">
      <h1 className="text-2xl font-bold text-zinc-50">Privacy</h1>
      <p>This is a private training app used by its owner only.</p>
      <p>
        When you connect Strava or WHOOP, the app reads your activities, recovery, sleep and strain so it can show them back to you and
        help plan your training. The data is stored in the app&apos;s own database and is not sold or shared with anyone.
      </p>
      <p>
        You can disconnect at any time from the app&apos;s Settings page, or from your Strava or WHOOP account settings. Disconnecting stops
        any new data coming in.
      </p>
    </main>
  );
}
