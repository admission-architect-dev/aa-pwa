# AUTH-04 Sign in with Google Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Students can sign up and sign in with Google through Better Auth, without Google ever silently taking over an existing password account.

**Architecture:** Better Auth's Google provider runs the OAuth code flow. We expose **only** `GET /api/auth/callback/google` (not Better Auth's catch-all), wrapped in our shared access check, so none of Better Auth's other HTTP endpoints (e.g. email sign-up) become reachable. Starting sign-in and linking are Server Actions that return Google's URL; the browser navigates there. We override Google's `getUserInfo` so the ID token's signature, audience, issuer and expiry are verified (Better Auth only *decodes* it in the code flow), and turn implicit account linking off so an existing email must link explicitly after a password check.

**Tech Stack:** Next.js 16.4.6 App Router, Better Auth 1.7.16 (`socialProviders.google`, `verifyGoogleIdToken` from `@better-auth/core/social-providers`), Zod 4, Mongoose 9, Vitest 5 + mongodb-memory-server. No new packages (test JWTs are signed with `node:crypto`).

**Spec:** `docs/BACKEND_SRD.md` §3.3 step 3, §4.1 workflow step 1, AUTH-04; §3.3 steps 1 and 4 for "Finish your account".

## Global Constraints

- AUTH-04: "Library verifies the ID token signature, audience and expiry server-side. If the email matches an existing password account, require the user to log in with the password once to link (prevents account takeover)."
- AUTH-04 test: "Forge a token with wrong audience: rejected. Sign in with Google using an existing email: linking prompt returned, not silent login."
- §3.3: "Google sign-in accounts are marked verified automatically because Google has verified the email." A Google token with `email_verified !== true` is refused.
- Redirect URI is exactly `${APP_URL}/api/auth/callback/google`.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are server-only (never `NEXT_PUBLIC_`), read from `.env.local` / Vercel, never printed or logged. Both set, or neither (Google button hidden).
- Google sign-up still needs date of birth (age 13–100), country (ISO alpha-2) and Terms acceptance (§3.3 step 1, AUTH-01 rules); under-18s go to `pending_guardian_consent` (§3.3 step 4).
- Admin/Super Admin stay refused until TOTP (same rule as password sign-in); suspended/deactivated accounts are refused.
- Every Server Action and the Route Handler go through `runGuarded`; requirement IDs in test names.

## Review Focus

1. **Google name breaks AUTH-01 name rules** (emoji, CJK, one letter): the callback must still create the account; "Finish your account" pre-fills the name and lets the user fix it. → Task 5 test.
2. **Google adds query parameters** (`scope`, `authuser`, `prompt`, `hd`, `iss`): the callback must not 422. → Task 3 test with all of them.
3. **User presses Cancel at Google** (`?error=access_denied`, no code): lands on `/login` with "Google sign-in was cancelled", no 500. → Task 3 test.
4. **Same email exists but was never verified** (someone pre-registered it): Google must not link; the message tells the user to reset their password, which confirms the email and removes the squatter's password. → Task 3 test (message code) + login copy in Task 6.
5. **Callback replayed** (back button, reused `state`, missing state cookie): error redirect to `/login`, no session, no 500. → Task 3 test.

---

### Task 1: Google config and verified ID tokens

**Files:**
- Modify: `src/config/env.ts` (add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` → `googleClientId`, `googleClientSecret: string | null`; refine: both or neither)
- Create: `src/lib/auth/google.ts`
- Test: `src/lib/auth/google.test.ts`, `tests/helpers/fake-google.ts`
- Modify: every test `deps.env` literal (add the two `null`s)

**Interfaces:**
- Produces: `googleProviderOptions(env: AppEnvConfig): GoogleOptions | null` (null when not configured); `GOOGLE_REDIRECT_PATH = "/api/auth/callback/google"`.
- Produces (test helper): `createFakeGoogle(clientId: string): { idToken(claims: Partial<GoogleClaims>, opts?: { wrongKey?: boolean }): string; fetch: typeof fetch }`. RS256 keys from `node:crypto.generateKeyPairSync`; `fetch` answers `https://www.googleapis.com/oauth2/v3/certs` (JWKS) and `https://oauth2.googleapis.com/token` (returns the next queued id_token), anything else → 404.

- [ ] **Step 1: Write failing tests** in `google.test.ts`, `describe("AUTH-04: Google ID token verification")`, calling the options' `getUserInfo({ idToken })` with fetch stubbed:
  - valid token → `{ user: { email: "ada@gmail.com", emailVerified: true, name: "Ada" } }`
  - `aud: "someone-else"` → `null` ("Forge a token with wrong audience: rejected")
  - signed with another key → `null`
  - `exp` in the past → `null`
  - `iss: "https://evil.example"` → `null`
  - `email_verified: false` → `null`
  - `googleProviderOptions` with one of the two env values missing → env parse fails; with both missing → `null`.
- [ ] **Step 2:** `pnpm vitest run src/lib/auth/google.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `googleProviderOptions`: `{ clientId, clientSecret, redirectURI: appUrl + GOOGLE_REDIRECT_PATH, prompt: "select_account", getUserInfo }`, where `getUserInfo` calls `verifyGoogleIdToken({ token, audience: clientId })` and returns `null` unless claims verify and `email_verified === true`; email lower-cased and trimmed.
- [ ] **Step 4:** Tests pass; `pnpm typecheck`.
- [ ] **Step 5: Commit** `feat(auth): AUTH-04 Google config with verified ID tokens`

### Task 2: "Profile incomplete" status and access rule

**Files:**
- Modify: `src/lib/auth/user.model.ts` (add `"pending_profile"` to `ACCOUNT_STATUSES`; **not** in `SIGNED_IN_STATUSES`)
- Modify: `src/lib/auth/session.ts` (`getSessionUser(headers, lookup, statuses = SIGNED_IN_STATUSES)`)
- Modify: `src/lib/access/guard.ts` (`AccessRule` gains `{ kind: "profile-incomplete" }`: requires a session whose status is `pending_profile`)
- Test: `tests/integration/access.test.ts`

**Interfaces:**
- Produces: `PROFILE_INCOMPLETE_STATUSES: ReadonlySet<AccountStatus> = new Set(["pending_profile"])`; access kind `"profile-incomplete"`.

- [ ] **Step 1: Failing tests:** a `pending_profile` user's cookie → `authenticated` rule answers 401; `profile-incomplete` rule passes with `ctx.user.status === "pending_profile"`; an `active` user → `profile-incomplete` answers 403.
- [ ] **Step 2:** Run, see FAIL. **Step 3:** Implement. **Step 4:** All integration tests pass.
- [ ] **Step 5: Commit** `feat(auth): pending_profile status and profile-incomplete access rule`

### Task 3: Google sign-in through Better Auth, and the callback route

**Files:**
- Modify: `src/lib/auth/auth.ts`:
  - `socialProviders: google ? { google } : {}`
  - `account.accountLinking: { enabled: true, disableImplicitLinking: true, requireLocalEmailVerified: true, allowDifferentEmails: false }`
  - `onAPIError: { errorURL: appUrl + "/login" }`
  - `databaseHooks.user.create.before`: when `context.path` starts with `/callback/`, set `status: "pending_profile"`, `role: "student"`, `emailVerified: true`
  - `databaseHooks.session.create.before`: on `/callback/` paths, load the user and return `false` if role ∈ `MFA_REQUIRED_ROLES` or status ∉ `SIGNED_IN_STATUSES ∪ PROFILE_INCOMPLETE_STATUSES`; otherwise keep today's country/signedInAt/lastSeenAt
  - `.after` hooks record audit `user.registered` (method google) and `auth.login` (method google)
- Modify: `src/lib/access/define-route.ts` (`respond?: "json" | "response"`: with `"response"` the handler's `Response` is returned as is, plus `X-Request-Id` and `Cache-Control: no-store`. This is the one route allowed to pass Better Auth's Set-Cookie through; comment why.)
- Create: `src/features/auth/server/google-flows.ts`
- Modify: `src/features/auth/schemas/auth.schema.ts` (`googleCallbackQuerySchema`: optional strings `code` ≤2048, `state` ≤512, `error` ≤100, `error_description` ≤500, `scope` ≤1000, `authuser` ≤10, `prompt` ≤50, `hd` ≤253, `iss` ≤100)
- Modify: `src/features/auth/server/actions.ts` (export `startGoogleSignIn`)
- Create: `src/app/api/auth/callback/google/route.ts` (`export const GET = defineRoute(googleCallbackDefinition)`)
- Test: `tests/integration/google-sign-in.test.ts`

**Interfaces:**
- Consumes: Task 1 `createFakeGoogle`, `googleProviderOptions`; Task 2 statuses.
- Produces:
  - `startGoogleSignInDefinition`: public, rate limit 20 / 15 min / IP [TBC], input `{}`, returns `{ url: string }`; calls `auth.api.signInSocial({ body: { provider: "google", callbackURL: "/continue", newUserCallbackURL: "/finish-account", errorCallbackURL: "/login", disableRedirect: true }, returnHeaders: true })` and copies the state cookie with `applySetCookies`. Throws `AppError("NOT_FOUND")` when Google isn't configured.
  - `googleCallbackDefinition`: public, `source: "query"`, `respond: "response"`, rate limit 30 / 15 min / IP [TBC]; builds a GET `Request` to `${appUrl}/api/auth/callback/google?<original query>` with `authHeaders(ctx.headers, ctx.meta)` and returns `getAuth(deps).handler(request)`.
  - Test helper in the suite: `googleRoundTrip(claims, { cookie? }) → Response` (start → take `state` from the URL and the state cookie → callback).

- [ ] **Step 1: Failing tests**, `describe("AUTH-04: Sign in with Google")`:
  - new Gmail user → 302 to `/finish-account`; user has `status: "pending_profile"`, `emailVerified: true`, `role: "student"`; one `accounts` row with `providerId: "google"`; session cookie set
  - "Forge a token with wrong audience: rejected": 302 to `/login?error=…`, no user, no session
  - "existing email: linking prompt, not silent login": a verified password account with the same email → 302 to `/login?error=account_not_linked`, no session row, no google `accounts` row
  - same for an unverified `pending_verification` account (Review Focus 4)
  - user already linked → 302 to `/continue`, session created, audit `auth.login`
  - linked user who is `suspended`, or role `admin` → 302 to `/login?error=…`, no session row
  - `?error=access_denied` with no code → 302 to `/login?error=access_denied` (Review Focus 3)
  - extra Google params present → not 422 (Review Focus 2)
  - missing state cookie, and the same `state` used twice → 302 to `/login?error=…`, no session (Review Focus 5)
  - start action when Google isn't configured → `NOT_FOUND`
  - `rbac-registry` test still passes with the new route
- [ ] **Step 2:** `pnpm vitest run tests/integration/google-sign-in.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Check in `better-auth/dist/api/routes/callback.mjs` that `context.path` is `"/callback/:id"` and what `false` from `session.create.before` produces. If it isn't a redirect, wrap it so the user still lands on `/login?error=signin_refused`.
- [ ] **Step 4:** Suite and all tests pass.
- [ ] **Step 5: Commit** `feat(auth): AUTH-04 Google sign-in with callback route and no implicit linking`

### Task 4: Link Google to an existing account (password once)

**Files:**
- Modify: `src/features/auth/server/google-flows.ts`, `actions.ts`, `auth.schema.ts` (`linkGoogleSchema = { currentPassword: string 1..128 }`)
- Test: `tests/integration/google-sign-in.test.ts`

**Interfaces:**
- Produces: `linkGoogleDefinition`: access `authenticated`, per-user limit 5 / hour [TBC], input `{ currentPassword }`, returns `{ url }`. It checks the password against the user's `credential` account with `verifyPassword` (wrong → `UNAUTHENTICATED`, counts toward the AUTH-03 account lock), then `auth.api.linkSocialAccount({ body: { provider: "google", callbackURL: "/settings?linked=google", errorCallbackURL: "/settings" }, headers, returnHeaders: true })`.

- [ ] **Step 1: Failing tests:**
  - "AUTH-04: password user links Google, then Google signs in": right password → round trip → google `accounts` row on the same user; a later Google sign-in creates a session
  - wrong password → `UNAUTHENTICATED`, no URL
  - Google email different from the account email → 302 to `/settings?error=<OAUTH_CALLBACK_ERROR_CODES.EMAIL_DOES_NOT_MATCH>`, no link
  - Google account already linked to another user → error, no link
  - a user with no password (Google-only) → `FORBIDDEN`
- [ ] **Step 2–4:** Fail → implement → pass.
- [ ] **Step 5: Commit** `feat(auth): AUTH-04 explicit Google linking after a password check`

### Task 5: Finish your account

**Files:**
- Modify: `google-flows.ts`, `actions.ts`, `auth.schema.ts` (`finishAccountSchema` = `signUpSchema.pick({ name, dateOfBirth, countryCode, acceptTerms })`)
- Test: `tests/integration/google-sign-in.test.ts`

**Interfaces:**
- Produces: `finishAccountDefinition`: access `profile-incomplete`, input `finishAccountSchema`, returns `{ home: string }`. It applies the same age 13–100 check as sign-up, writes name/DOB/country/`termsVersion: CURRENT_TERMS_VERSION`/`termsAcceptedAt: clock.now()`, sets `status: statusAfterEmailConfirmed(dob, now)` with the update filtered on `status: "pending_profile"`, and records audit `user.profile_completed`.

- [ ] **Step 1: Failing tests:**
  - adult → `active`, `{ home: homePathFor("student") }`
  - 16-year-old → `pending_guardian_consent`
  - 12-year-old → 422 `age_out_of_range`
  - Google name "🦄": the callback still creates the account; `finishAccount` with "🦄" → 422 on `name`, with "Ada Lovelace" → OK (Review Focus 1)
  - an `active` user calling it → 403
  - `acceptTerms: false` → 422
- [ ] **Step 2–4:** Fail → implement → pass.
- [ ] **Step 5: Commit** `feat(auth): finish-your-account step for Google sign-ups`

### Task 6: Screens

**Files:**
- Create: `src/features/auth/components/google-button.tsx` (client: calls `startGoogleSignIn`, then `window.location.assign(url)`. Not a form redirect, because CSP `form-action 'self'` would block the hop to Google.)
- Create: `src/features/auth/components/finish-account-form.tsx`
- Create: `src/app/(auth)/finish-account/page.tsx` (no session or not `pending_profile` → `/login`), `src/app/(auth)/continue/page.tsx` (`pending_profile` → `/finish-account`, otherwise `homePathFor(role)`)
- Modify: `(auth)/login/page.tsx`, `(auth)/register/page.tsx` ("Continue with Google" above the form, only when configured; `?error=` mapped through a fixed zod enum → message, unknown → generic)
- Modify: `security-panel.tsx` ("Connect Google" with a password field; shows "Connected" when linked)

Error copy (exact):
- `account_not_linked`: "An account with this email already exists. Sign in with your password, then connect Google in Settings → Security. Forgot it? Reset your password first."
- `access_denied`: "Google sign-in was cancelled."
- anything else: "We couldn't sign you in with Google. Try again, or use your email and password."

- [ ] **Step 1:** Use `next-dev-loop` / `webapp-testing` on `pnpm dev` (port 3000, local Mongo):
  - The button takes the browser to `accounts.google.com` with `redirect_uri=http://localhost:3000/api/auth/callback/google`.
  - `/login?error=account_not_linked` shows the copy above.
  - `/finish-account` without a session redirects to `/login`.
  - No console errors.
- [ ] **Step 2:** Run `web-design-guidelines` on the four touched screens (labels, focus, keyboard, 360 px width).
- [ ] **Step 3: Commit** `feat(auth): Google button, finish-account and link screens`

### Task 7: Finish

- [ ] **Step 1:** Update `docs/RISK-REGISTER.md`:
  - Google OAuth client ownership / verification status
  - the callback query allowlist (new Google params would 422)
  - no "unlink Google" yet
  - the real Google round trip is only tested by hand
- [ ] **Step 2:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build`. All green, with exact counts reported.
- [ ] **Step 3:** Manual real-Google test on `http://localhost:3000`, with the keys from `.env.local`. This needs Irtaza's client to list that redirect URI, and our account to be a test user.
- [ ] **Step 4:** `requesting-code-review`, fix findings test-first, then `finishing-a-development-branch` (push and open the PR only on your go-ahead).

---

## Changes made while building (2026-11-20)

- Task 2's tests live in `tests/integration/google-sign-in.test.ts` (the access suite has no signed-in users).
- Task 3: a refused session arrives as Better Auth's own redirect (`/login?error=unable_to_create_session`), so no extra wrapper was needed.
- Task 4: a wrong password answers 400 `invalid_password` with a per-user limit of 5 per hour (like change password). It doesn't touch the AUTH-03 sign-in lock, because the person is already signed in.
- Task 5: everyone, under-18s included, goes to `homePathFor(role)` after finishing (same as password sign-in).
- Task 6: the error copy lives in `src/features/auth/google-messages.ts`, unit-tested. Settings shows a "Google sign-in" section with the password form.
