# Production setup (Vercel Hobby, deployed by GitHub Actions)

Production is the live app at `https://theadmissionarchitect.com`, launching 3 December 2026. **Set up and live since 29 November 2026** (database, settings, indexes, Super Admin, scheduler and domain all done); this file is the record of how, and the guide to rebuild it. It runs on Vercel's free **Hobby** plan (owner's decision 2026-11-29, risk **R108**). Vercel's rules limit Hobby to non-commercial use, so move to **Pro** at the first paid client or any warning from Vercel. Staging on Netlify stays as the fallback.

## 17 December 2026: the old Vercel account was closed down (R144)

Vercel paused the old account (`muhammad-ibrahim-sohails-projects`, project `aa-pwa`) for going over the Hobby limit on **Fluid Active CPU** (6h 19m of 4h). Its CPU chart showed about 6–8 minutes a day from 29 Nov to 13 Dec (mostly the scheduler's ~2,350 job calls a day), then ~25 min on 14 Dec, ~2h 15m on 15 Dec and ~1h 50m on 16 Dec (catalogue imports, index jobs and testing; per-route detail had expired). The owner decided to stay on Hobby under a new account. Done on 17 Dec:

- Removed `theadmissionarchitect.com`, `www.` and the `aa-pwa.vercel.app` redirect from the old project, and deleted the domain (with its `staging.` alias) from the old account. DNS stays at Namecheap and was not touched.
- Deleted the old deploy token (`aa-production-github-deploy`) in Vercel and the `VERCEL_TOKEN` secret in GitHub. The old project was not linked to the repository. The old project itself was kept (not deleted).
- Still to do by the owner: uninstall the **Vercel** GitHub App from the `admission-architect-dev` organisation (Settings → GitHub Apps).

Settings the old project had, to recreate in the new project (names only; values were never read): `APP_ENV`, `APP_URL`, `TRUST_PROXY_HOPS`, `MONGODB_URI`, `MONGODB_DB`, `AUTH_SECRET`, `JOB_SECRET`, `GROQ_API_KEY`, `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `STUDENT_SIGN_UP`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `DAILY_API_KEY`, `DAILY_DOMAIN`, and for staging previews `STAGING_PASSWORD`. Secret values can't be read back from Vercel: make new `AUTH_SECRET` (everyone signs in again), `JOB_SECRET` (also update the Cloudflare scheduler) and Atlas password; take the other keys from each service's dashboard.

**GitHub builds the app and uploads it to Vercel** (`.github/workflows/deploy-production.yml`). Vercel never gets access to the private repository.

Rules:

- Real data. Use different secrets and a different database from staging and development.
- Never paste a key or database link into chat, code or GitHub. Enter them only in Vercel, Cloudflare or Atlas. The only thing that goes into GitHub is the Vercel token, as a **secret**.
- Don't connect the repository to Vercel ("Import Git Repository"), and never make the repository public.

## 1. Production database (Atlas, free M0)

1. In Atlas, create a **new project** called `aa-pwa-production`, and a free **M0** cluster on **AWS, Mumbai (ap-south-1)** called `aa-production`. Mumbai matches the app's servers (`vercel.json`).
2. Under **Database Access**, add the user `aa-app` with `readWrite` on the **`aa_production`** database only. Use an Atlas-generated password (letters and numbers only).
3. Under **Network Access**, allow `0.0.0.0/0`. Vercel has no fixed addresses, so the long random password is the main protection (R108).
4. Copy the connection link, put `/aa_production` right before the `?`, and put the real password in place of `<db_password>`. Keep it in your password manager for step 4.

M0 has **no automatic backups**. A nightly backup is still to be built (R108).

## 2. Let GitHub deploy to Vercel

1. In Vercel, open your avatar → **Account Settings → Tokens → Create**. Name it `aa-production-github-deploy`. Scope: your Hobby account. Give it an **expiry date** (90 days). Copy it once.
2. In GitHub, open `admission-architect-dev/aa-pwa` → **Settings → Secrets and variables → Actions → New repository secret**, and add `VERCEL_TOKEN` with that token.
3. If it leaks, delete it in Vercel and make a new one.

## 3. First run (creates the project)

Run **Actions → Deploy production → Run workflow** (branch `main`), or `gh workflow run deploy-production.yml --ref main`.

The project already exists (new Hobby account since 17 Dec 2026, R144). To rebuild from scratch, run `powershell -ExecutionPolicy Bypass -File ops\vercel\new-project.ps1` with a fresh token: it saves the token in GitHub, creates an empty project `aa-pwa` **without importing the repository**, asks for each Production setting (hidden for secrets) and prints the Team ID and Project ID to put into `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` in the workflow. Don't use `vercel link`: it connects the GitHub repository, after which every merge deploys itself without the CI check (happened once, 2026-11-29). If **Settings → Git** in Vercel ever shows a connected repository, disconnect it. `vercel.json` also turns Git deploys off.

## 4. Settings to enter in Vercel

In Vercel → project `aa-pwa` → **Settings → Environment Variables**, add these for the **Production** environment. Mark keys and the database link as **Sensitive**.

**Required**

| Name | Value |
|---|---|
| `APP_ENV` | `production` |
| `APP_URL` | `https://theadmissionarchitect.com` (no slash at the end). Before the domain is moved (step 6), use the project's `https://aa-pwa.vercel.app` address |
| `TRUST_PROXY_HOPS` | `1` |
| `MONGODB_URI` | The `aa_production` link from step 1 |
| `MONGODB_DB` | `aa_production`. Not secret. The app refuses to start on MongoDB's default `test` database (R109) |
| `AUTH_SECRET` | First set-up only: a new random value (command below), never the staging one. **Save it in the password manager.** Moving hosts or accounts: reuse the same value. A new one makes every two-step login key, saved chat, support ticket and certificate code unreadable (R40) |
| `JOB_SECRET` | A different new random value. You'll also give it to the scheduler in step 7 |
| `GROQ_API_KEY` | A new production key from console.groq.com |
| `TURNSTILE_SECRET_KEY` | From a Cloudflare Turnstile widget for `theadmissionarchitect.com` (not the test key) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | The same widget's site key (public). The widget's hostnames: `theadmissionarchitect.com`, `www.theadmissionarchitect.com`, `aa-pwa.vercel.app` |
| `RESEND_API_KEY` | A new production key from Resend |
| `EMAIL_FROM` | `Admission Architect <no-reply@theadmissionarchitect.com>` |

| `STUDENT_SIGN_UP` | `open` (owner's decision 2026-11-29: students can create accounts from launch) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | A **separate production** OAuth client in Google Cloud (step 8) |

**Optional**: the same as staging (`docs/STAGING_SETUP.md`, step 3): phone-notification keys (make new ones for production), `PAID_CALLS_OFF`, `AI_DAILY_MESSAGE_CAP`.

Editing a saved setting in Vercel asks for a code sent to the account's email, so only the account owner can change them.

Make each random value on your computer and paste it straight into Vercel:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Settings are read at build time, so **run the deploy again after changing any of them**.

## 5. Deploy

Run the workflow again. It refuses if CI hasn't passed for that commit. When it finishes, the app is live at the `aa-pwa-….vercel.app` address shown in the log and in Vercel.

Then build the database indexes (run again after every deploy, it's safe to repeat):

```powershell
$env:PROD_URL = "https://theadmissionarchitect.com"; $env:PROD_JOB_SECRET = "PASTE-JOB-SECRET"
```

```powershell
Invoke-RestMethod -Method Post -Uri "$env:PROD_URL/api/v1/jobs/sync-indexes" -Headers @{ Authorization = "Bearer $env:PROD_JOB_SECRET" }
```

Success shows `failed : 0`. Until the domain works (step 6), use the `vercel.app` address instead.

## 6. The address

The domain is registered at Namecheap, but its records already point at Vercel (`@` A record and `www` CNAME), because the previous website was the Vercel project `frontend-verc`. So the switch happens **inside Vercel**, with no Namecheap change:

1. Vercel → project `aa-pwa` → **Settings → Domains → Add Existing**, enter `theadmissionarchitect.com`, untick "Redirect apex domains to www", and confirm **Move domains** from `frontend-verc`.
2. Edit `theadmissionarchitect.com`: **Connect to an environment → Production**.
3. Edit `www.theadmissionarchitect.com`: **Redirect → 308 Permanent → theadmissionarchitect.com**.
4. Change `APP_URL` (step 4) and the scheduler's `APP_URL` (step 7) to `https://theadmissionarchitect.com`, then deploy again.

Never change the `MX` records or the email `TXT` records (Zoho mail SPF and verification, Resend DKIM, `send` and `_dmarc`). To roll back, move the domain back to `frontend-verc` the same way.

## 7. Timed jobs (free Cloudflare Worker)

The same as staging step 6, but named `aa-production-scheduler`, with `APP_URL` set to `https://theadmissionarchitect.com` and the production `JOB_SECRET`.

## 8. Accounts and sign-in

1. **Make yourself Super Admin**, as in staging step 5.2, but in the `aa_production` database.
2. **Google sign-in**: a separate OAuth client `aa-production` (Google Cloud → APIs & Services → Credentials → Create credentials → OAuth client ID → Web application). Origins: `https://theadmissionarchitect.com`, `https://aa-pwa.vercel.app`. Redirect URIs: the same two addresses followed by `/api/auth/callback/google`. The consent screen must be **In production**, not Testing, or only listed testers can sign in.

### Locked out of two-step login

Try these in order:

1. Use a recovery code on the two-step page. If the saved key can't be read (R40), this restarts the set-up.
2. Another Super Admin: Admin, Users, the person, "Reset two-step sign-in".
3. Last resort, only for the owner's own account when nobody else can reset it. In Atlas, Browse Collections, `aa_production`:
   1. `users`: filter `{ "email": "<your email, lower case>" }` and copy the `_id`. Change nothing here.
   2. `mfaFactors`: filter `{ "_id": "<that id>" }`. Exactly one record must show. Delete that one record.
   3. Sign in **straight away** and finish the set-up. Until then the password alone is enough to start it.
   4. Save the new recovery codes, and note the date and reason in the risk register (R147): this step isn't in the app's audit log.

## 8b. File storage (Cloudflare R2, QA #29)

Without this, files are stored inside the database (512 MB in total on the free tier) and uploads are limited to 4 MB by Vercel. With it, new files go to R2 (free up to 10 GB) and documents up to their own limit (10 MB) upload straight from the browser. Files already in the database keep working.

1. Cloudflare dashboard → **R2 Object Storage** → **Create bucket**: name `aa-pwa-files`, location **Asia-Pacific** (automatic is fine). Leave public access **off**.
2. In the bucket → **Settings** → **CORS policy** → **Add CORS policy**, and paste:

   ```json
   [{ "AllowedOrigins": ["https://theadmissionarchitect.com"], "AllowedMethods": ["PUT"], "AllowedHeaders": ["content-type"], "MaxAgeSeconds": 3600 }]
   ```

3. Same page → **Object lifecycle rules** → **Add rule**: prefix `incoming/`, delete objects after **1 day** (abandoned uploads).
4. R2 overview → **Manage API tokens** → **Create API token**: permission **Object Read & Write**, **Apply to specific buckets only**: `aa-pwa-files`, TTL as you like. Copy the **Access Key ID** and **Secret Access Key** once.
5. In Vercel → project → **Environment Variables** (Production):

   | Name | Value | Type |
   |---|---|---|
   | `R2_ACCOUNT_ID` | the 32-character Account ID on the R2 overview page | Config |
   | `R2_BUCKET` | `aa-pwa-files` | Config |
   | `R2_ACCESS_KEY_ID` | from step 4 | Secret |
   | `R2_SECRET_ACCESS_KEY` | from step 4 | Secret |

   Set all four or none: the app refuses to start with only some.
6. Deploy. The content security policy then allows uploads to your own R2 account only.

## 9. Check it works

Work through `docs/DEPLOY_CHECKLIST.md` and the smoke test in `docs/STAGING_SETUP.md` step 7. In production, also check that pages **don't** send `X-Robots-Tag: noindex`, and that online checkout is off (bank transfer only at launch).
