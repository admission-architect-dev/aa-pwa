# Production setup (Vercel Hobby, deployed by GitHub Actions)

Production is the live app at `https://theadmissionarchitect.com`, launching 3 December 2026. It runs on Vercel's free **Hobby** plan (owner's decision 2026-11-29, risk **R108**). Vercel's rules limit Hobby to non-commercial use, so move to **Pro** at the first paid client or any warning from Vercel. Staging on Netlify stays as the fallback.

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

The project already exists. To rebuild from scratch, create an empty project `aa-pwa` in Vercel **without importing the repository**, and put its Project ID and the account's Team ID into `VERCEL_PROJECT_ID` and `VERCEL_ORG_ID` in the workflow. Don't use `vercel link`: it connects the GitHub repository, after which every merge deploys itself without the CI check (happened once, 2026-11-29). If **Settings → Git** in Vercel ever shows a connected repository, disconnect it. `vercel.json` also turns Git deploys off.

## 4. Settings to enter in Vercel

In Vercel → project `aa-pwa` → **Settings → Environment Variables**, add these for the **Production** environment. Mark keys and the database link as **Sensitive**.

**Required**

| Name | Value |
|---|---|
| `APP_ENV` | `production` |
| `APP_URL` | `https://theadmissionarchitect.com` (no slash at the end) |
| `TRUST_PROXY_HOPS` | `1` |
| `MONGODB_URI` | The `aa_production` link from step 1 |
| `MONGODB_DB` | `aa_production`. Not secret. The app refuses to start on MongoDB's default `test` database (R109) |
| `AUTH_SECRET` | A new random value (command below). Never the staging one |
| `JOB_SECRET` | A different new random value. You'll also give it to the scheduler in step 7 |
| `GROQ_API_KEY` | A new production key from console.groq.com |
| `TURNSTILE_SECRET_KEY` | From a Cloudflare Turnstile widget for `theadmissionarchitect.com` (not the test key) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | The same widget's site key (public) |
| `RESEND_API_KEY` | A new production key from Resend |
| `EMAIL_FROM` | `Admission Architect <no-reply@theadmissionarchitect.com>` |

**Optional**: the same as staging (`docs/STAGING_SETUP.md`, step 3): Google sign-in, `STUDENT_SIGN_UP`, phone-notification keys, `PAID_CALLS_OFF`, `AI_DAILY_MESSAGE_CAP`. Make new phone-notification keys for production.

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

## 6. The address (Namecheap)

This **replaces the current website**. Do it when the app is ready, and **keep your email working**.

1. In Vercel → project → **Settings → Domains**, add `theadmissionarchitect.com` and `www.theadmissionarchitect.com` (set `www` to redirect to the main address).
2. Vercel shows the records to add. In Namecheap → **Domain List → Manage → Advanced DNS**:
   - change only the `@` and `www` records to what Vercel shows;
   - **don't touch** `MX` records or `TXT` records for email (SPF, DKIM, DMARC, Resend). They keep email working.
3. Vercel adds the HTTPS certificate by itself once the records work (minutes to a few hours).

## 7. Timed jobs (free Cloudflare Worker)

The same as staging step 6, but named `aa-production-scheduler`, with `APP_URL` set to `https://theadmissionarchitect.com` and the production `JOB_SECRET`.

## 8. Accounts and sign-in

1. **Make yourself Super Admin**, as in staging step 5.2, but in the `aa_production` database.
2. **Google sign-in**: add `https://theadmissionarchitect.com/api/auth/callback/google` to the Google client's redirect URIs.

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
