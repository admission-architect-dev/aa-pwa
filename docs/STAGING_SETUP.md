# Staging setup (free Vercel)

Staging is the private test copy of the whole app, for about a week of testing before the 12 December launch. It runs on the free Vercel Hobby plan (owner's decision, 2026-11-23). Read risk R69 first: Vercel's Terms limit Hobby to personal or non-commercial use, so **the public launch must not run on this plan without a fresh decision.**

Rules while on staging:

- Test data only. No real student names, documents, enquiries or payments.
- Never paste a key or database link into chat, code or GitHub. Enter them only in Vercel, Cloudflare or Atlas.
- Use different secrets and a different database from development.

You'll need about an hour. Steps 1–4 make the site run; step 5 makes the timed jobs run; step 6 checks it.

## 1. Staging database (Atlas, free)

1. In Atlas, create a **new project** called `aa-staging` and a free **M0** cluster in it.
2. Under **Database Access**, add a user with access to the **`aa_staging`** database only (`readWrite`). Use the generated password.
3. Under **Network Access**, allow `0.0.0.0/0`. Vercel's free plan has no fixed address, so the long random password is the main protection.
4. Copy the connection link and put `/aa_staging` right before the `?`. Keep it for step 3.

## 2. Vercel project

1. Sign in at vercel.com with a free account and choose **Add New → Project**.
2. Import `admission-architect-dev/aa-pwa` and name the project **`aa-pwa-staging`**. Vercel detects Next.js and pnpm by itself; leave the build settings as they are.
3. **If Vercel refuses the private organisation repository or asks for Pro, stop.** Don't copy the code to a personal repository. Tell Claude, so the deploy route can be decided.
4. Before the first deploy, add the settings in step 3.
5. After the project exists, go to **Settings → Git → Ignored Build Step** and choose **Only build production**. Otherwise branch previews fail, because the settings below apply to Production only.

## 3. Settings to enter in Vercel

Add these under **Settings → Environment Variables**, for **Production** only. The app refuses to start if a required one is missing, and the error names it (never its value).

**Required**

| Name | Value |
|---|---|
| `APP_ENV` | `staging` |
| `APP_URL` | The project's `https://….vercel.app` address, with no slash at the end |
| `TRUST_PROXY_HOPS` | `1` |
| `MONGODB_URI` | The `aa_staging` link from step 1 |
| `AUTH_SECRET` | A new random value (see below) |
| `JOB_SECRET` | A different new random value. You'll also give it to the scheduler in step 5 |
| `GROQ_API_KEY` | A key from console.groq.com (free tier is fine for staging) |
| `TURNSTILE_SECRET_KEY` | From a Cloudflare Turnstile widget for the staging address. To start quickly, use Cloudflare's published test secret `1x0000000000000000000000000000000AA`, which always passes |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | The same widget's site key (public). Test value: `1x00000000000000000000AA` |
| `RESEND_API_KEY` | From Resend |
| `EMAIL_FROM` | The same verified sender used locally |

**Optional**

| Name | Value |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in. Set both or neither |
| `STUDENT_SIGN_UP` | Leave unset for the waitlist-only launch (new student accounts are refused). Set to `open` to let testers sign up. **Redeploy after changing it** |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Phone notifications. Make them with the command below; without them push stays off |
| `PAID_CALLS_OFF` | `1` stops every paid AI and speech call at once (emergency switch). Leave unset normally |
| `AI_DAILY_MESSAGE_CAP` | Assistant messages per day for the whole site. Default 100 |

Make each random value on your computer, then paste the result straight into Vercel:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Make the phone-notification keys (prints three lines to copy into Vercel):

```powershell
node scripts/generate-vapid-keys.mjs
```

If `APP_URL` wasn't known before the first deploy, set it and **redeploy**, because links and sign-in depend on it.

## 4. After the first deploy

1. **Build the database indexes.** In PowerShell, replace the two placeholders and run (the secret stays on your computer):

   ```powershell
   $env:STAGING_URL = "https://YOUR-PROJECT.vercel.app"; $env:STAGING_JOB_SECRET = "PASTE-JOB-SECRET"
   ```

   ```powershell
   Invoke-RestMethod -Method Post -Uri "$env:STAGING_URL/api/v1/jobs/sync-indexes" -Headers @{ Authorization = "Bearer $env:STAGING_JOB_SECRET" }
   ```

   Success shows `failed : 0`. Run it again after every deploy (it's safe to repeat).

2. **Make yourself Super Admin.** Sign up on staging with email and password (set `STUDENT_SIGN_UP=open` first if it's closed, then close it again). In Atlas → `aa_staging` → `users`, find your email and change `role` to `super_admin`. Sign out and in: you'll be asked to set up two-step sign-in with an authenticator app.
3. **Google sign-in** (if used): add `https://<staging address>/api/auth/callback/google` to the Google client's redirect URIs.
4. Check that responses carry `X-Robots-Tag: noindex` (staging must stay out of search engines).

## 5. Timed jobs (free Cloudflare Worker)

Vercel's free cron runs once a day and can't send the job secret, so a small free Cloudflare Worker calls the jobs instead. It uses the Cloudflare account you already need for Turnstile. The code is `ops/scheduler/worker.js`; the timings are in `docs/SCHEDULED_JOBS.md`.

1. In Cloudflare, go to **Workers & Pages → Create → Create Worker**, name it `aa-staging-scheduler` and deploy the starter.
2. Choose **Edit code**, replace everything with the contents of `ops/scheduler/worker.js`, and **Deploy**.
3. Under **Settings → Variables and Secrets**, add:
   - `APP_URL` (type Text): the staging address, no slash at the end;
   - `JOB_SECRET` (type **Secret**): the same value as in Vercel.
4. Under **Settings → Triggers → Cron Triggers**, add `* * * * *` (every minute). The Worker works out which jobs are due each minute.
5. After a few minutes, open the Worker's **Logs**: you should see `jobs.ok`. `jobs.failed` with 401 means the two `JOB_SECRET` values differ.

This stays inside Cloudflare's free plan (about 1,440 runs a day; the limit is 100,000).

## 6. Check it works

Work through `docs/DEPLOY_CHECKLIST.md` and the go-live checks (R68). The quickest smoke test:

- the home page and `/offline` load; the browser offers to install the app;
- you can sign in and see the Admin dashboard;
- an enquiry from `/contact` appears in Admin → Leads, and its confirmation email arrives;
- the AI assistant answers (needs the Groq key and articles loaded);
- **Admin → Spending** shows the AI budget, and **Admin → Settings → Spending and kill switches** works.
