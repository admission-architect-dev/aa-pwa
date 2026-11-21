# Deploy checklist

## After every staging or production deploy: build database indexes (R8)

Production doesn't build MongoDB indexes by itself. Without them, duplicate-protection rules aren't enforced and the AI assistant can only offer a counsellor.

Run this once the new version is live. `JOB_SECRET` must be the value set on that environment. Never paste it into chat or commit it.

```bash
curl --fail-with-body -X POST -H "Authorization: Bearer $JOB_SECRET" "$APP_URL/api/v1/jobs/sync-indexes"
```

Success looks like `"failed":0`. The job only adds indexes, never drops them, and is safe to repeat.

If it returns 503, treat the deploy as not finished. The response names each affected model. `DuplicateKey` means existing data breaks a unique rule: fix that data, then run the job again.

## Scheduled jobs (R49)

Call these with the same `Authorization: Bearer` header:

| Job | How often |
|---|---|
| `POST /api/v1/jobs/lead-sla` | Every 15 minutes |
| `POST /api/v1/jobs/mock-sample-cleanup` | Daily |
