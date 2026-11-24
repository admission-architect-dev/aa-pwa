# Staging setup (free Vercel)

Staging is the private test copy of the site. It uses the free Vercel Hobby plan by the owner's decision on 2026-11-23. Read risk R69 first: Vercel's Terms limit Hobby to personal or non-commercial use, so **the public launch must not run on this plan without a fresh decision.**

Rules while on staging:

- Test data only. No real student names, documents, enquiries or payments.
- Never paste a key or database link into chat, code or GitHub. Enter them only in Vercel.
- Use different secrets and a different database from development.

## 1. Staging database (Atlas, free)

1. In Atlas, create a **new project** called `aa-staging` and a free **M0** cluster in it.
2. Under **Database Access**, add a user with access to the **`aa_staging`** database only (`readWrite`).
3. Under **Network Access**, allow `0.0.0.0/0`. Vercel's free plan has no fixed address, so the long random database password is the main protection. Use the generated one.
4. Copy the link and put `/aa_staging` right before the `?`. Keep it for step 3.

## 2. Vercel project

1. Sign in at vercel.com with a free account and choose **Add New → Project**.
2. Import `admission-architect-dev/aa-pwa` and name the project **`aa-pwa-staging`**.
3. **If Vercel refuses the private organisation repository or asks for Pro, stop.** Don't copy the code to a personal repository. Tell Claude, so the deploy route can be decided.
4. Before deploying, add the settings in step 3.
5. After the project exists, go to **Settings → Git → Ignored Build Step** and choose **Only build production**. Otherwise branch previews fail, because the settings below apply to Production only.

## 3. Settings to enter in Vercel

Add these under **Settings → Environment Variables**, for **Production** only.

| Name | Value |
|---|---|
| `APP_ENV` | `staging` |
| `APP_URL` | The project's `https://….vercel.app` address, with no slash at the end |
| `TRUST_PROXY_HOPS` | `1` |
| `MONGODB_URI` | The `aa_staging` link from step 1 |
| `AUTH_SECRET` | A new random value (see below) |
| `JOB_SECRET` | A different new random value |
| `GROQ_API_KEY` | From console.groq.com |
| `TURNSTILE_SECRET_KEY` | From a Cloudflare Turnstile widget for the staging address |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | The same widget's site key (this one is public) |
| `RESEND_API_KEY` | From Resend |
| `EMAIL_FROM` | The same verified sender used locally |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional. Set both or neither |
| `STUDENT_SIGN_UP` | Leave unset for the waitlist-only launch (new student accounts are refused). Set to `open` only to test sign-up. **Redeploy after changing it**, because pages are built ahead of time |

Make each random value by running this on your computer, then paste the result straight into Vercel:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

If `APP_URL` wasn't known before the first deploy, set it and **redeploy**, because links and sign-in depend on it.

## 4. After the first deploy

1. Build the database indexes (see `docs/DEPLOY_CHECKLIST.md`).
2. For Google sign-in, add `https://<staging address>/api/auth/callback/google` to the Google client's redirect URIs.
3. Check that the response has `X-Robots-Tag: noindex`.

## Scheduled jobs on the free plan

Vercel Hobby cron runs at most once a day and can't send our job header, so it can't run the 15-minute enquiry alert. GitHub Actions every 15 minutes would use about 2,900 minutes a month, more than a free private organisation includes. The plan is a small free **Cloudflare Worker** that calls the job endpoints with `JOB_SECRET`, using the Cloudflare account already needed for Turnstile. It's set up after the first deploy.
