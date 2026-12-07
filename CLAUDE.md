@AGENTS.md

# Training dashboard

Mikey's personal, mobile-first training app. Only he uses it. He is not technical: give plain, short, click-by-click answers, no jargon or tables unless asked.

Live: https://training-dashboard-black.vercel.app (password is the `APP_PASSWORD` setting in Vercel; ask Mikey, never print it).
Code: this folder, pushed to the private GitHub repo `training-dashboard`, branch `main`.

## What it does

- **Home** (`src/app/page.tsx`): This week / This month switch (`?range=month`). Running km vs target (Settings weekly value, ×weeks for a month, or the sum of km in planned runs), cardio time, lifts, plan done, active days — each with the *whole* previous week/month total underneath ("Last week: 32 km") — Mikey found part-week ▲/▼ deltas useless before Sunday. Tapping the Plan tile opens a sheet of what's left: coming up, and not done yet; rows open the session with `back=/`. Tapping Cardio time opens a sheet with totals per type (Run, Ride, Workout…) and each session. Both use `src/components/SheetTile.tsx`. Km chart: 8 weeks or 6 months. Recent sessions.
- **Schedule** (`src/app/schedule/page.tsx` + `src/components/Calendar.tsx`): day/week/month views, All/Running/Lifting filter, select + copy/paste sessions (single, day, week, "paste week here" keeps weekdays), drag and drop between days (press and hold on touch), edit panel. Day view always shows a week strip.
- **Strength session** (`src/app/session/[id]`): tap a strength session to log it. Plan lines like `Bench press 4 x 6-8`, `Box squat 8/6/4/3` (pyramid) and `Superset: a / b 3 x 12` become set rows (`src/lib/plan.ts`). Per-exercise notes (`Exercise.note`, "+ Note" under the name; last time's note shows under "Last time"; an exercise with only a note is kept). Autofill copies the last filled set's weight and fills reps per set from the block plan, else pyramid reps, else the same reps / a fixed "3 x 8" number (and fills the source set's reps if only weight was typed). "Last time" + Same again. Saved to `strength_sessions` with `planned_id`. **Autosaves** (`autosaveStrength`): ~0.8s after each edit and when the page is hidden; a copy is kept in localStorage (`strength-draft-<plannedId>`) until the save succeeds, restored on reopen, retried when offline. One log per planned session (both save paths look up by `planned_id`). Exercises with no name are not saved. Removed (or renamed) planned exercises are stored in `strength_sessions.skipped` (lowercased plan names) so they don't come back from the plan; nothing is inserted until a set or note is logged (any row that day ticks the session as done), so pre-logging removals live in the phone copy.
- **Run session** (`src/app/run/[id]`): Strava activity for that day vs plan, laps from Strava (cached in `activities.laps`), each lap matched to the nearest target pace written in the plan (`src/lib/running.ts`).
- **Block** (`src/app/strength`, engine `src/lib/block.ts`, data `src/lib/blocks.ts`): 6-week strength block planner. Per lift: start e1RM (typed, from W1 weights, or last logged) → goal e1RM, scheme family + phase ladder (e.g. 10-8-6-4 → 8-6-4-3 → 6-4-3-2), every set's weight = course e1RM × rep % (editable table) rounded to 2× smallest plate, plate breakdown, manual cell overrides (never overwritten), suggestions (stalling / ahead / off course, accept or dismiss). Blocks live in the `blocks` table (lifts JSONB). Logging stays in the Schedule logger: sessions are matched to block lifts by name (`nameKey`) and week by date, and the logger shows the block's planned weights as hints with "Use plan".
- **Done status** (`completion()` in `src/lib/data.ts`): % of a planned session done. Strength = logged sets ÷ planned sets (`parsePlan`), matched by `planned_id`; a Strava WeightTraining with no log = 50%. Run/ride/swim = Strava km ÷ planned km (or minutes ÷ planned minutes, else any activity = 100%). Others = any activity that day. ≥80% green ✓, >0 orange (shows %), 0 and day passed red ✕. Used by the schedule (week/day marks, month dots) and home (Plan count = green only; sheet lists the rest with "x% done"/"Missed").
- **WODs** (`withWods()` in `src/lib/data.ts`): a planned `wod` counts as 15 min cardio (`WOD_MINUTES`) and as done once its day arrives, as a synthetic activity with `source: "plan"`, unless Strava has a WOD/Workout (`wod`/`other`) that day, which is used instead. Cardio sums use `source !== "manual"`. Used on home and schedule.
- **Progress** (`src/app/progress`): goals (up to 2 free-text, `settings.goals`, `src/components/progress/Goals.tsx`), race estimates 5K/10K/half (Riegel ^1.06 from the fastest-predicting Strava run ≥3 km in the last 8 weeks, `raceEstimates()` in `src/lib/insights.ts`), Coach's review (Claude writes a 3-section review of the last 4 weeks oriented to the goals, on tap only; `/api/insights` streams text and saves to `settings.review`; facts come from `trainingDigest()`; lifting time = watch time or 2.5 min/set estimate), then compound lifts (`isCompound` in `src/lib/progress.ts`) with est. 1RM chart per lift.
- **Settings**: Strava connect/sync, weekly running target, sign out.
- Strava sync: on page load if older than 15 min, plus a daily Vercel cron (`vercel.json` → `/api/cron/sync`).
- **Claude connector** (`src/app/api/mcp/route.ts` + `src/lib/mcp.ts`): a small MCP server (stateless Streamable HTTP, plain JSON-RPC, no SDK) so Mikey's personal Claude app (phone) can manage training by chat. Tools: get_schedule, add_sessions, update_session, delete_sessions, log_lifting, get_lift_history. Auth: `Authorization: Bearer <MCP_KEY>` (Vercel env, sensitive); excluded from the password cookie in `src/proxy.ts`. The key can also go in the address (`/api/mcp/<MCP_KEY>`, `src/app/api/mcp/[key]/route.ts`) because claude.ai's connector form now only offers Sign in now / Sign in when needed / No sign in (OAuth or nothing): Mikey adds it with URL `https://training-dashboard-black.vercel.app/api/mcp/<MCP_KEY>` and "No sign in". (Confirmed working 2026-12-05; pasting the key in the form with the bare URL failed with "couldn't start sign in".) Each request logs one `[mcp]` line (auth result + user agent, never the key) to help debug. Never print that URL in logs or docs. To change the key: replace `MCP_KEY` in Vercel, redeploy, update it in the connector.

- **Coach chat** (floating bubble on every page via `Shell`; opens as a half-height bottom panel, page above stays usable (body gets padding-bottom), expand button for near full height, → `src/components/CoachChat.tsx`, `src/app/api/coach/route.ts`, engine `src/lib/coach.ts`): Claude (`claude-opus-5-5`, effort medium, `fallbacks: "default"`) streamed as NDJSON. Each message carries the current page; `describePage()` adds a `role: "system"` note after the user message ("sent while looking at …") — no `clear_at`, because tool results count as new user turns and would clear it mid-answer. Emits `changed` after edits so the page behind `router.refresh()`es. Tools = the connector's `TOOLS` (`src/lib/mcp.ts`) in-process, plus Garmin via AthleteData through the MCP connector (beta `mcp-client-2025-11-20`) only if `ATHLETEDATA_MCP_URL` + `ATHLETEDATA_TOKEN` are set (Mikey mostly uses his personal Claude app for Garmin). Needs `ANTHROPIC_API_KEY` (his platform.claude.com account). **Photos**: picture button (and paste) in the chat; the browser shrinks each to a JPEG ≤1800 px (`shrink()` in `CoachChat.tsx`), up to 4 per message, sent as base64 image blocks (`photos` in the POST body, checked in the route). The system prompt tells Claude how to turn a workout photo into sessions: strength pieces → one `strength` session (lift lines only, since every line becomes a logger row; logs weights via `log_lifting` if shown, lb→kg), conditioning → one `wod` session (workout as written + score), today unless stated, update an existing same-kind session rather than duplicate. Photos stay in the stored history; past ones show as "📷 Photo". History in `coach_chats` (newest row = current), append-only; "New chat" inserts a row. Test locally against a fake Messages API via `ANTHROPIC_BASE_URL`.

## Stack

Next.js 16 (App Router, read `AGENTS.md`: APIs differ from older Next.js; docs in `node_modules/next/dist/docs/`), React 19, Tailwind 4, Postgres via the `postgres` package. Hosted on Vercel (Hobby), database is Neon (free) connected through Vercel. Password lock is `src/proxy.ts`. Server actions in `src/app/actions.ts`. Schema is created/migrated on first connect in `src/lib/db.ts` (`CREATE ... IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`).

Without `DATABASE_URL`, local dev uses an in-process PGlite database in `.localdb`. `.env.local` holds `APP_PASSWORD=test123` and `AUTH_SECRET` for local testing.

## Gotchas (learned the hard way)

- **JSONB: pass JS objects/arrays as query params, never `JSON.stringify(...)`.** On Neon, a stringified value gets stored as a JSON *string* and breaks `jsonb_array_elements` (this crashed every session page once). PGlite hides the bug locally.
- Port 3123 on this Mac is used by something else; test locally on another port, e.g. `npx next start -p 3471`.
- Deleting a planned session from its own page must redirect (pass `back`), or the page re-renders a deleted row.
- Session/run pages take `?back=` (the schedule URL they came from) so Back/Save/Delete return to the same calendar view.

## Workflow

- Check: `npx next typegen && npx tsc --noEmit && npx eslint src && npm run build`.
- Test UI at phone size (390x844) before deploying. Screenshot and look at it.
- Deploy: commit, `git push`, then `npx vercel deploy --prod --yes` (the Vercel CLI is already logged in on this Mac; project is linked in `.vercel/`).
- Change live data (e.g. load a coach's plan): `npx vercel env pull <scratch file> --environment production --yes`, read `DATABASE_URL` from it, run a short `node -e` script with `postgres(url, { ssl: "require", prepare: false })`, then delete the scratch file. Insert planned sessions into `planned (day, kind, title, notes)`; `kind` is one of `run, ride, swim, strength, wod, other`; `notes` is one item per line.
- Logs: `npx vercel logs --environment production --query 'level:error'` (Hobby keeps about 30 minutes).

## How Mikey uses it

His coach sends the week's plan (usually pasted into chat, or by email). Load it as planned sessions: strength lines in `Exercise sets x reps` or pyramid `a/b/c/d` form so the logger parses them; leave out weights unless asked; keep run paces in the text (`5:15/km`) so the run screen can compare them.

## Ideas not built yet

- Weekly report for the coach (km, runs vs plan, lifts), optionally drafted to Gmail (could also be done through the Claude connector).
- Rest timer in the strength logger.
- Auto-load coach plan emails each morning (needs the coach's name/email).
- Show the pace result on the schedule card ("4:24 vs 4:22").
