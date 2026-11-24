# Training dashboard

A personal, mobile-friendly training dashboard: cardio pulled in from Strava, weight training logged by hand, and a weekly training schedule.

## Settings (environment variables)

| Name | What it is |
| --- | --- |
| `APP_PASSWORD` | The password to sign in |
| `AUTH_SECRET` | Any long random string |
| `DATABASE_URL` | Postgres connection string (Neon) |
| `STRAVA_CLIENT_ID` / `STRAVA_CLIENT_SECRET` | From strava.com/settings/api |
| `CRON_SECRET` | Any long random string; protects the daily Strava sync |
| `APP_TZ` | Optional time zone, defaults to `Europe/London` |

Locally, without `DATABASE_URL`, the app uses a built-in database stored in `.localdb`.

## Run locally

```
npm install
npm run dev
```
