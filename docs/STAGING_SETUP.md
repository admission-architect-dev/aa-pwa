# Staging setup

## Staging on Vercel (from 14 Dec 2026)

Staging moved from Netlify to Vercel on 14 Dec 2026 (owner's decision). It is a **preview copy** in the same Vercel project as production, at **https://staging.theadmissionarchitect.com**, built by GitHub Actions (`.github/workflows/deploy-staging.yml`). It uses Vercel's separate **Preview** settings, never the Production ones, and sits behind the shared staging password instead of Vercel's own login (owner's decision, 14 Dec).

Rules: test data only; keys and database links go only into Vercel, Atlas or Cloudflare, never into chat, code or GitHub; staging uses its own database (`aa_staging`) and its own secrets.

### One-time setup

1. **Address.** Vercel → project → **Settings → Domains → Add** `staging.theadmissionarchitect.com`. Don't assign it to a branch or to production. Vercel shows a DNS record; add it in Namecheap → **Advanced DNS**: type **CNAME**, host `staging`, value as Vercel shows (usually `cname.vercel-dns.com`). Leave every other record alone (including Google's TXT record).
2. **Vercel's login off for previews.** Vercel → project → **Settings → Deployment Protection → Vercel Authentication**: turn it off (or set it to production only). The app's staging password protects staging instead.
3. **Preview settings.** Vercel → project → **Settings → Environment Variables**. Add each one with **only "Preview"** ticked (never Production). Copy values from the old Netlify site, or make new ones:

   | Name | Value |
   |---|---|
   | `APP_ENV` | `staging` |
   | `APP_URL` | `https://staging.theadmissionarchitect.com` |
   | `TRUST_PROXY_HOPS` | `1` |
   | `MONGODB_URI` | the `aa_staging` link (staging cluster) |
   | `MONGODB_DB` | `aa_staging` |
   | `STAGING_PASSWORD` | the shared staging password (12+ characters) |
   | `AUTH_SECRET`, `JOB_SECRET` | staging's own values, never production's |
   | `GROQ_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM` | staging values (as on Netlify) |
   | `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | a Turnstile widget that lists `staging.theadmissionarchitect.com` |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | optional; add `https://staging.theadmissionarchitect.com/api/auth/callback/google` to that client |
   | `STUDENT_SIGN_UP` | as on Netlify |
   | `DAILY_API_KEY`, `DAILY_DOMAIN` | the Daily key and `admissionarchitect.daily.co` (video calls) |

   The deploy refuses to build unless `APP_ENV=staging`, `MONGODB_DB=aa_staging`, `APP_URL` is the staging address and `STAGING_PASSWORD` is set.
4. **Atlas.** Staging cluster → **Network Access** must allow `0.0.0.0/0` (Vercel has no fixed addresses); the password protects it.
5. **Timed jobs.** Cloudflare → **aa-staging-scheduler** → settings: change `APP_URL` to `https://staging.theadmissionarchitect.com`.

### Deploy

```powershell
gh workflow run deploy-staging.yml --ref main --repo admission-architect-dev/aa-pwa
```

To try a pull request before merging it, add its branch: `-f branch=feat/my-change`. It deploys only if CI passed on that branch's latest commit. Staging then runs that branch until the next deploy, so redeploy `main` afterwards (R137). After any deploy that changes the database, run sync-indexes against staging with the staging `JOB_SECRET` (`docs/DEPLOY_CHECKLIST.md`).

---

## Old: staging on Netlify (retired 14 Dec 2026)

Kept for reference until the Netlify site, `netlify.toml` and the `NETLIFY_AUTH_TOKEN` / `NETLIFY_SITE_ID` secrets are removed.


Staging is the private test copy of the whole app, for about a week of testing before the 12 December launch. It runs on Netlify's free plan (owner's decision, 2026-11-27, risk R91). Netlify's free plan can't pull code from a private organisation repository, so **GitHub builds the site and uploads it to Netlify** (`.github/workflows/deploy-staging.yml`). The repository stays private. Netlify's free plan allows commercial use, but the launch host is still an open decision (R69).

Rules while on staging:

- Test data only. No real student names, documents, enquiries or payments.
- Never paste a key or database link into chat, code or GitHub. Enter them only in Netlify, Cloudflare or Atlas. The only things that go into GitHub are the Netlify deploy token and the project ID, and only as **secrets**.
- Use different secrets and a different database from development.
- Don't connect the repository to Netlify (no "Import from Git"), and never make the repository public.

You'll need about an hour. Steps 1–5 make the site run; step 6 makes the timed jobs run; step 7 checks it.

## 1. Staging database (Atlas, free)

1. In Atlas, create a **new project** called `aa-staging` and a free **M0** cluster in it.
2. Under **Database Access**, add a user with access to the **`aa_staging`** database only (`readWrite`). Use the generated password.
3. Under **Network Access**, allow `0.0.0.0/0`. Netlify's free plan has no fixed address, so the long random password is the main protection.
4. Copy the connection link and put `/aa_staging` right before the `?`. Keep it for step 3.

## 2. Netlify project (free, no card)

1. Sign up at netlify.com on the free plan. **Don't** give Netlify access to the GitHub organisation; it isn't needed.
2. On your computer, make an empty folder called `aa-placeholder` with one file, `index.html`, containing the word `staging`.
3. In Netlify choose **Add new project → Deploy manually** and drop the `aa-placeholder` folder. This only creates the project; the first real deploy replaces it.
4. Under **Project configuration → General → Project details → Change project name**, name it **`aa-pwa-staging`**. The address becomes `https://aa-pwa-staging.netlify.app` (or the name you chose, if that one is taken).
6. Under **Project configuration → General → Visitor access → Edit visibility**, choose **Public** for **Production and previews** and save. New Netlify projects start **Private** (only your Netlify team can open them), which also blocks the index command and the scheduler with `401`. Staging still sends `noindex`, and admin pages need their own sign-in.
5. On the same page, copy the **Project ID**. You'll need it in step 4.

## 3. Settings to enter in Netlify

Add these under **Project configuration → Environment variables → Add a variable**. Keep the default scopes (all) and the **same value for all deploy contexts**. Where Netlify offers **Contains secret values**, tick it for keys and the database link (secrets are hidden from the GitHub build; the app skips the three it doesn't need while building, R92). Save each value somewhere private too: Netlify never shows a secret again, and you'll need `JOB_SECRET` twice more. The app refuses to start if a required setting is missing, and the error names it (never its value).

**Required**

| Name | Value |
|---|---|
| `APP_ENV` | `staging` |
| `APP_URL` | The project's `https://….netlify.app` address, with no slash at the end |
| `TRUST_PROXY_HOPS` | `1` |
| `MONGODB_URI` | The `aa_staging` link from step 1, with the real password in place of `<db_password>` (no `<` `>`). Use an Atlas-generated password (letters and numbers only), or symbols break the link |
| `AUTH_SECRET` | A new random value (see below) |
| `JOB_SECRET` | A different new random value. You'll also give it to the scheduler in step 6 |
| `GROQ_API_KEY` | A key from console.groq.com (free tier is fine for staging) |
| `TURNSTILE_SECRET_KEY` | From a Cloudflare Turnstile widget for the staging address. To start quickly, use Cloudflare's published test secret `1x0000000000000000000000000000000AA`, which always passes |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | The same widget's site key (public). Test value: `1x00000000000000000000AA` |
| `RESEND_API_KEY` | From Resend |
| `EMAIL_FROM` | The same verified sender used locally, with a name: `Admission Architect <no-reply@theadmissionarchitect.com>` |

**Optional**

| Name | Value |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in. Set both or neither |
| `STUDENT_SIGN_UP` | Leave unset for the waitlist-only launch (new student accounts are refused). Set to `open` to let testers sign up. **Redeploy after changing it** |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Phone notifications. Make them with the command below; without them push stays off |
| `PAID_CALLS_OFF` | `1` stops every paid AI and speech call at once (emergency switch). Leave unset normally |
| `AI_DAILY_MESSAGE_CAP` | Assistant messages per day for the whole site. Default 100 |

Make each random value on your computer, then paste the result straight into Netlify:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Make the phone-notification keys (prints three lines to copy into Netlify):

```powershell
node scripts/generate-vapid-keys.mjs
```

Settings are read when the site is built, so **redeploy after changing any of them** (step 5).

### Shared staging password (decision #9, 6 Dec)

Add `STAGING_PASSWORD` to the staging settings (wherever staging runs: Netlify or a Vercel preview/staging environment), at least 12 characters, made by you and shared with testers privately. Every page then shows the browser's own sign-in box; any user name works. Scheduled jobs, payment webhooks and `/api/v1/health` skip it (they check their own secret or signature). Never set it in production: the app refuses to start if you do. Remove it to open staging again.

## 4. Let GitHub deploy to Netlify

1. In Netlify, open your avatar → **User settings → Applications → Personal access tokens → New access token**. Name it `aa-staging-github-deploy` and give it an **expiry date** (60 days is enough for staging). Copy the token once; Netlify won't show it again.
2. In GitHub, open `admission-architect-dev/aa-pwa` → **Settings → Secrets and variables → Actions → New repository secret**, and add:
   - `NETLIFY_AUTH_TOKEN`: the token from step 1;
   - `NETLIFY_SITE_ID`: the Project ID from step 2.
3. Don't save the token anywhere else. If it leaks, delete it in Netlify and make a new one.

The token can act on your whole Netlify account, which is why it lives only as a GitHub secret and has an expiry date.

## 5. Deploy

Deploys are **by hand**: GitHub → **Actions → Deploy staging → Run workflow** (branch `main`), or `gh workflow run deploy-staging.yml --ref main`. It builds the app and uploads it to Netlify (about 5–10 minutes), and refuses if CI hasn't passed for that commit. Deploy after merging app changes or changing a setting, not after docs-only changes: each production deploy costs about **15 of the free plan's 300 credits a month** (Netlify → team → **Usage & billing**). When credits run out, Netlify pauses the site until the next period.

After the first deploy:

1. **Build the database indexes.** In PowerShell, replace the two placeholders and run (the secret stays on your computer):

   ```powershell
   $env:STAGING_URL = "https://aa-pwa-staging.netlify.app"; $env:STAGING_JOB_SECRET = "PASTE-JOB-SECRET"
   ```

   ```powershell
   Invoke-RestMethod -Method Post -Uri "$env:STAGING_URL/api/v1/jobs/sync-indexes" -Headers @{ Authorization = "Bearer $env:STAGING_JOB_SECRET" }
   ```

   Success shows `failed : 0`. Run it again after every deploy (it's safe to repeat). `401` means the secret doesn't match Netlify's; `503` means the app can't reach the database: check `https://<staging address>/api/v1/health` and the function log (**Logs → Functions** in Netlify), where `bad auth` means the password in `MONGODB_URI` is wrong.

2. **Make yourself Super Admin.** Sign up on staging with email and password (set `STUDENT_SIGN_UP=open` and redeploy first if it's closed, then close it again). In Atlas → `aa_staging` → `users`, find your email and change `role` to `super_admin`. Sign out and in: you'll be asked to set up two-step sign-in with an authenticator app.
3. **Google sign-in** (if used): add `https://<staging address>/api/auth/callback/google` to the Google client's redirect URIs.
4. Check that responses carry `X-Robots-Tag: noindex` (staging must stay out of search engines).

## 6. Timed jobs (free Cloudflare Worker)

Netlify's free plan has no way to call the jobs with the job secret every few minutes, so a small free Cloudflare Worker calls them instead. It uses the Cloudflare account you already need for Turnstile. The code is `ops/scheduler/worker.js`; the timings are in `docs/SCHEDULED_JOBS.md`.

1. In Cloudflare, go to **Workers & Pages → Create → Create Worker**, name it `aa-staging-scheduler` and deploy the starter.
2. Choose **Edit code**, replace everything with the contents of `ops/scheduler/worker.js`, and **Deploy**.
3. Under **Settings → Variables and Secrets**, add:
   - `APP_URL` (type Text): the staging address, no slash at the end;
   - `JOB_SECRET` (type **Secret**): the same value as in Netlify.
4. Under **Settings → Trigger events → Cron triggers → Add**, choose **Cron expression**, enter `* * * * *` (every minute) and click **Add**, then click **Save** in the **Unsaved changes** bar at the bottom of the page. Without that last click nothing is saved, although the page shows "Every minute". The Worker works out which jobs are due each minute. A new trigger can take up to 15 minutes to start.
5. After a few minutes, open the Worker's **Logs**: you should see `jobs.ok`. `jobs.failed` with 401 means the two `JOB_SECRET` values differ.

This stays inside Cloudflare's free plan (about 1,440 runs a day; the limit is 100,000). On Netlify these calls use free-plan credits: check **Usage** in Netlify after the first day (R91).

## 7. Check it works

Work through `docs/DEPLOY_CHECKLIST.md` and the go-live checks (R68). The quickest smoke test:

- the home page and `/offline` load; the browser offers to install the app;
- you can sign in and see the Admin dashboard;
- an enquiry from `/contact` appears in Admin → Leads, and its confirmation email arrives;
- the AI assistant answers (needs the Groq key and articles loaded);
- **Admin → Spending** shows the AI budget, and **Admin → Settings → Spending and kill switches** works.
