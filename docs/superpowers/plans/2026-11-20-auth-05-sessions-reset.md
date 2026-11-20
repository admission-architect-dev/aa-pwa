# AUTH branch 2: sessions, devices, sign-out everywhere, password reset

Branch: `feature/AUTH-05-sessions-reset` · Requirements: **AUTH-05, AUTH-06, AUTH-07, ADM-01** (session part) (SRD v1.3 §4.1, §4.x ADM) · Closes risk rows **R15, R16**.
Needs **two human reviewers** (auth). No new packages.

## Decisions (grilling, 2026-11-20)

1. Device country comes from Vercel's `x-vercel-ip-country` when running on Vercel (`VERCEL=1`); "Unknown" anywhere else. No geo-IP database.
2. Implausible travel [TBC]: if a session is used from a different country than it signed in from, that session ends and the user is emailed. Logged for Haider as [TBC].
3. Staff (Mentor, Content Editor, Admin, Super Admin): 8 hours from login, **no sliding**. Admin/Super Admin also end after **30 minutes idle**. Students, Parents, Partners: 30 days sliding, with the browser cookie refreshed too (R16).
4. Forgot-password form always shows Turnstile (SRD 7.x CAPTCHA list).
5. A Security section on `/settings`: device list (browser, country, last active, "this device"), per-device sign-out, "Sign out of all devices", change password. A sign-out button in the signed-in header.
6. Reuse of a revoked session fails and emails the owner, at most once a day.

## How each SRD rule is met

| Rule | How |
|---|---|
| Session rotated on login, privilege change, password change (AUTH-05, §4.1) | Every sign-in creates a new session. Password change and reset revoke the others and issue a new one. `revokeAllSessions(userId)` helper for role changes (used by ADM later; tested now). |
| Sessions revocable individually; device records with user agent, IP country, last seen (AUTH-05) | Better Auth `sessions` gain `country` and `lastSeenAt` (additional fields). `country` is set when the session is created (`databaseHooks.session.create.before`), from a trusted header our code sets like the client IP. `lastSeenAt` is updated by `getSessionUser`, at most once a minute. |
| "Copy a session cookie, log out the original device: copy rejected" (AUTH-05) | Logout deletes the session row; the copy finds nothing. |
| Revoked token used → request fails, user emailed (§4.1 step 5) | Every revoke (logout, per-device, all devices, reset, travel rule) records a SHA-256 of the session token in `revokedSessions` (TTL 30 days). `getSessionUser` checks it when a cookie finds no session; if found, emails "unusual activity" (once a day per user, via a hold). |
| Implausible travel (AUTH-05 [TBC]) | `getSessionUser` compares the request country with the session's; a different known country ends the session (recorded as revoked) and emails the user. |
| Logout and all devices (AUTH-06) | Actions `signOut` (exists), `signOutDevice`, `signOutEverywhere`. |
| Reset: single-use, 30 min, identical response within ±100 ms, revokes all sessions (AUTH-07) | `resetPasswordTokenExpiresIn: 1800`; Better Auth deletes the token on use and stores it hashed (`storeIdentifier: "hashed"`, set in branch 1). Our `requestPasswordReset` action does only the Turnstile check and the rate limit inline, then hands the lookup and email to `defer` (after the response), so every answer is the same and equally fast. `revokeSessionsOnPasswordReset: true` (set in branch 1). New passwords get the same 10–128 and breached-password checks. A reset also confirms the email (it proves ownership): `pending_verification` → active, or guardian consent if under 18. |
| Staff 8 h, admin idle 30 min (§4.1, ADM-01) | **Changed while building (code review 2026-11-20):** Better Auth slides every session's database expiry, so the limits are enforced by our rules instead: `session-policy.ts` on every session read, the device list hides and ends sessions the rules have expired, and a password change keeps a staff member's original sign-in time. `getSessionUser` ends Admin/Super Admin sessions idle over 30 min (`lastSeenAt`, app clock). |
| Sliding cookie for students (R16) | A small client component in the signed-in layouts calls a `refreshSession` Server Action at most once a day (remembered in `localStorage`), which writes Better Auth's refreshed cookie. |
| Signed-in areas actually require a session | `(portal)`, `(mentor)`, `(partner)`, `(admin)` layouts check the session inside a Suspense boundary and redirect to `/login` (admin also requires an admin role). Today these placeholder pages render for anyone. |

## Rate limits (new, [TBC] for Haider, added to R13)

Forgot password: 5 per IP per hour and 3 per email per hour. Change password: 5 per user per 15 min (a wrong current password counts). Device sign-out actions: 30 per user per hour.

## Files

- `src/config/env.ts`: `onVercel` (from `VERCEL`).
- `src/lib/http/request-meta.ts`: `country` (only when `onVercel`), passed to Better Auth as a trusted header (`authHeaders`).
- `src/lib/auth/auth.ts`: session additional fields, database hooks (staff expiry, no sliding), `resetPasswordTokenExpiresIn`, `sendResetPassword`, `onPasswordReset`.
- `src/lib/auth/session-policy.ts` (+test): pure rules: `sessionLimitsFor(role)`, `isIdleExpired`, `isCountryJump`.
- `src/lib/auth/revoked-sessions.ts`: `revokedSessions` model, `recordRevoked`, `wasRevoked`, `revokeAllSessions(userId)`.
- `src/lib/auth/session.ts`: idle, travel and revoked-reuse checks; `lastSeenAt` update.
- `src/features/auth/server/session-flows.ts` + `actions.ts`: `listDevices`, `signOutDevice`, `signOutEverywhere`, `changePassword`, `requestPasswordReset`, `resetPassword`, `refreshSession`.
- `src/features/auth/components/`: forgot-password form, reset-password form, security panel (devices, change password), sign-out button, session refresher.
- Pages: `(auth)/forgot-password`, `(auth)/reset-password`, `(portal)/settings` Security section; signed-in layouts gate on the session.
- `tests/integration/sessions.test.ts`.

## Tasks (each ends with lint, typecheck, tests and a commit prefixed with its requirement ID)

1. **AUTH-05 policy + device fields**: env/meta country, session fields and hooks, `session-policy` unit tests (staff 8 h, no sliding, admin idle 31 min → ended, country jump).
2. **AUTH-05 revocation**: `revokedSessions`, reuse email once a day, travel rule, `revokeAllSessions`. Tests: copy cookie + logout → rejected + one email; second reuse same day → no second email.
3. **AUTH-06**: device list, sign out one device, sign out everywhere (second device rejected), change password (others revoked, current one kept).
4. **AUTH-07**: forgot/reset actions. Tests: unknown vs known email give the same body, with timing inside ±100 ms over repeated runs; link works once; expires after 30 min; reset revokes every session; breached new password refused; Turnstile required.
5. **Gates + R16**: signed-in layouts require a session (admin needs an admin role); sign-out button; daily cookie refresh.
6. **UI**: forgot/reset pages, Security section; browser check; code review; risk register (close R15/R16, add the travel [TBC] and new limits); PR.
