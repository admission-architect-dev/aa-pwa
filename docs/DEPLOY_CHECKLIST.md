# Deploy checklist

## After every staging or production deploy: build database indexes (R8)

Production doesn't build MongoDB indexes by itself. Without them, duplicate-protection rules aren't enforced and the AI assistant can only offer a counsellor.

Run this once the new version is live. `JOB_SECRET` must be the value set on that environment. Never paste it into chat or commit it.

```bash
curl --fail-with-body -X POST -H "Authorization: Bearer $JOB_SECRET" "$APP_URL/api/v1/jobs/sync-indexes"
```

On Windows (PowerShell), see step 4 of `docs/STAGING_SETUP.md`.

Success looks like `"failed":0`. The job only adds indexes, never drops them, and is safe to repeat.

If it returns 503, treat the deploy as not finished. The response names each affected model. `DuplicateKey` means existing data breaks a unique rule: fix that data, then run the job again.

## Scheduled jobs (R49)

All 13 job endpoints and their timings are in `docs/SCHEDULED_JOBS.md`. The free Cloudflare Worker in `ops/scheduler/worker.js` calls them every minute as they fall due; setting it up is step 5 of `docs/STAGING_SETUP.md`. Each job takes a lock and is safe to repeat.
