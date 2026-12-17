# Scheduled jobs

Every job takes a lock, so a second copy started while one runs answers 409 at once, and a run is abandoned after 4 minutes (GUARD-10). Every job is a `POST` to the app with the header `Authorization: Bearer <JOB_SECRET>`. Each one is safe to run twice or to overlap (idempotent), so the scheduler can be any service (Cloudflare Worker cron, GitHub Actions, Vercel Cron) and can change later. Add a row here whenever a module adds a job, and add it to `SCHEDULED_JOBS` in `src/features/scheduler/server/tick.ts`.

**Since 17 Dec 2026 (R144) the scheduler makes one call, `POST /api/v1/jobs/tick`, every 15 minutes** (~96 calls a day instead of ~2,350). The app works out which jobs are due and runs them side by side, each with its own lock. Calling 13 endpoints on their own timers started the app so often that it used up Vercel's free CPU allowance with no visitors. Jobs that ran every 2 or 5 minutes now run every 15; hourly jobs are spread over the quarter hours; the daily ones run in the 03:30 UTC call. The single-job endpoints below still work for a manual run. Heavy one-off work (catalogue imports, index sync, relabelling) should run from a laptop, not on Vercel.

| Path | How often (via tick) | What it does |
|---|---|---|
| `/api/v1/jobs/tick` | every 15 minutes | Runs every job below that is due |
| `/api/v1/jobs/sync-indexes` | once after every deploy (not via tick) | Creates or updates database indexes (R8) |
| `/api/v1/jobs/mock-engine` | every 15 minutes (was 2) | Closes timed-out test sections, grades essays (MOCK) |
| `/api/v1/jobs/speaking` | every 15 minutes (was 2) | Transcribes and scores speaking tests, deletes old recordings (SPEAK) |
| `/api/v1/jobs/notifications` | every 15 minutes (was 5) | Retries failed emails (NOTIF) |
| `/api/v1/jobs/bookings` | every 15 minutes (was 5) | Releases unpaid slot holds, sends session reminders (BOOK) |
| `/api/v1/jobs/lead-sla` | every 15 minutes | Flags enquiries nobody answered in time (LEAD) |
| `/api/v1/jobs/payments` | every 15 minutes | Expires unpaid orders, makes invoice PDFs, renewal reminders (PAY) |
| `/api/v1/jobs/privacy` | hourly | Builds data downloads, finishes account deletions after the grace period (PROF, AUTH-10) |
| `/api/v1/jobs/internships` | hourly | Expires unanswered internship offers, starts programmes, at-risk alerts, deletes old messages (VINT) |
| `/api/v1/jobs/support` | hourly | Alerts staff before support questions pass their reply time; deletes saved assistant chats past retention (KB-06/07) |
| `/api/v1/jobs/guard` | hourly | Budget alerts at 50/80/100%, spending spike alerts, housekeeping (GUARD-11/13) |
| `/api/v1/jobs/applications` | hourly | Application deadline reminders at 30, 14, 7 and 1 days (APP) |
| `/api/v1/jobs/audit-export` | daily | Archives the previous day's audit log with a count check (AUD) |
| `/api/v1/jobs/mock-sample-cleanup` | daily | Deletes unclaimed free IELTS sample attempts |
