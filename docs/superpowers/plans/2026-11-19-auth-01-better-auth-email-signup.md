# AUTH branch 1: Better Auth, email + password sign-up, verification, lockout

Branch: `feature/AUTH-01-better-auth-email-signup` · Requirements: **AUTH-01, AUTH-02, AUTH-03** (SRD v1.3 §3.3, §4.1) · Decision #12: **Better Auth** (2026-11-19).

Needs **two human reviewers** (auth). Later branches: (2) sessions / logout everywhere / reset AUTH-05–07, (3) Google AUTH-04 + "Finish your account", (4) TOTP for Admin/Super Admin, (5) guardian consent AUTH-08, (6) Apple.

## Decisions this plan rests on (grilling, 2026-11-19)

- Better Auth, Google now and Apple later (Admission Architect-owned developer accounts; Apple needs D-U-N-S and https staging).
- Argon2id via `@node-rs/argon2` instead of Better Auth's default scrypt.
- Email: Resend (Admission Architect account). Until the key exists, emails print to the server console.
- Breached-password check against Have I Been Pwned (k-anonymity); **fails open** with a log line if the service is down.
- "Staff" = Mentor, Content Editor, Admin, Super Admin → 8-hour sessions; Admin/Super Admin also 30-min idle and mandatory TOTP. Students, Parents, Partners → 30 days sliding.
- Collections: `users`, `sessions`, `accounts`, `verifications`, with our fields on `users`.

## What Better Auth does vs. what the SRD asks (checked in the 1.7.x source)

| SRD rule | Better Auth behaviour | What we do |
|---|---|---|
| Sign-up response identical whether the email exists (AUTH-01, §3.3) | Identical 200 only when `requireEmailVerification: true` | Set it. Test both cases return the same body. |
| Argon2id (AUTH-01) | scrypt by default; `emailAndPassword.password.{hash,verify}` overridable | Plug in `@node-rs/argon2` (Argon2id, OWASP params). |
| Password 10–128 chars, breached check (AUTH-01) | Defaults 8–128; HIBP plugin **fails closed** (500 when HIBP is down) | `minPasswordLength: 10`; our own small HIBP check in the sign-up action (2 s timeout, fail open + log). Plugin not used. |
| Verification link single-use, 24 h, stored as SHA-256 hash (AUTH-02) | Signed JWT, not stored, reusable until expiry (default 1 h) | **Changed while building:** our own links (`emailVerificationTokens`: SHA-256 hash, 24 h, atomic single use, newest link only). Gap closed. Confirming takes a click, because email scanners open links. |
| Resend max 3/hour (AUTH-02) | Generic rate limiter | Our MongoDB rate limit keyed by account (3 per hour). |
| Reset/other tokens stored hashed | `verification.storeIdentifier: "hashed"` available | Set it. |
| Session token stored hashed (§4.1 step 3) | Stored **plain** in `sessions.token` | **Gap:** not configurable. Risk row; mitigated by Atlas access controls. |
| 5 fails / account / 15 min → 15-min lock + email; 20 / IP / 15 min → CAPTCHA (AUTH-03) | Not built in | Our own counters in `rateLimits` around sign-in; Turnstile check when the IP threshold is hit. |
| Same error for wrong email and wrong password (AUTH-03) | Same message | Keep; add a test. |
| TOTP backup codes single-use and hashed (§3.2, branch 4) | Stored encrypted (custom option must be reversible) | **Gap**, flagged now; decided in branch 4. |
| Telemetry | Off unless enabled; no endpoint by default | Set `telemetry: { enabled: false }` explicitly. |

## How it plugs into the server base (RBAC-01)

- Sign-up, sign-in, sign-out and resend-verification are **Server Actions** built with `defineAction`, which call `auth.api.*` on the server. They get our validation (unknown fields rejected, trimming), rate limits, audit entries and the standard error body.
- **Changed while building:** no Better Auth HTTP route in this branch (verification links are ours). Branch 3 adds `src/app/api/auth/[...all]/route.ts` for Google/Apple callbacks, wrapped with an allowlist so the RBAC-01 registry test still passes.
- Sessions live in the database, so the access check now opens the database to authenticate, but only when the request carries a session cookie.
- `getSessionUser()` (the stub from PR #4) reads the Better Auth session and returns `{ id, role, status, permissions }`. Only `active` accounts count as signed in; `pending_verification` users are treated as signed out.

## Data (backend developer to confirm in review)

`users`: Better Auth's fields (`_id` UUIDv7 string, `name`, `email` lower-cased, `emailVerified`, `image`, `createdAt`, `updatedAt`) plus `role` (default `student`, `input: false`), `status` (`pending_verification` → `active`; later `pending_guardian_consent`, `locked`, `suspended`, `deactivated`), `dateOfBirth`, `countryCode` (ISO alpha-2), `termsVersion`, `termsAcceptedAt`. Unique index on `email`.
`sessions`, `accounts` (password hash lives here), `verifications`: Better Auth's fields, renamed collections, TTL index on `expiresAt` for `verifications`.

## Files

- `src/lib/auth/auth.ts`: the Better Auth instance (server-only; Mongo adapter on the mongoose client so transactions work; ids from our UUIDv7 generator; `disabledPaths`; cookie names; telemetry off).
- `src/lib/auth/password.ts` (+test): Argon2id hash/verify.
- `src/lib/auth/breached-password.ts` (+test with a stubbed fetch): HIBP range check, fail open.
- `src/lib/auth/session.ts`: real `getSessionUser`.
- `src/lib/auth/define-auth-handler.ts` + `src/app/api/auth/[...all]/route.ts`.
- `src/lib/email/send-email.ts`: `EmailSender` interface, console sender (dev/test), Resend sender via `fetch` (no SDK package).
- `src/features/auth/schemas/*.ts`: sign-up/sign-in schemas (SRD field rules, trimmed and normalised first).
- `src/features/auth/server/{sign-up,sign-in,sign-out,resend-verification}.action.ts`, `src/features/auth/server/login-lockout.ts`.
- `src/features/auth/components/*` + `src/app/(auth)/sign-up`, `sign-in`, `verify-email` pages (placeholders exist from FOUNDATION-01).
- `src/config/env.ts`: `RESEND_API_KEY`, `EMAIL_FROM` (required outside local).
- `docs/RISK-REGISTER.md`: rows for the gaps above, Apple not in SRD, "staff" definition missing from SRD.

## Tasks (each ends with lint, typecheck, tests and a commit prefixed `AUTH-0x:`)

0. **Packages** (after SkillSpector scan + your approval): `better-auth`, `@better-auth/mongo-adapter` (same version), `@node-rs/argon2`. Pin the newest release that is at least 14 days old (today: 1.7.16), unless the changelog between that and the latest has a security fix, in which case take the fixed one. None of the three run install scripts.
1. **AUTH-01 core**: auth instance, Argon2id, collections and indexes, `getSessionUser`. Tests: the hash is Argon2id; a registered user is `pending_verification`.
2. **AUTH-01 sign-up action**: validation (each invalid case → 400 VALIDATION_FAILED with field codes. *The SRD acceptance test says 422; our Appendix B maps validation to 400. Flag to Haider.*), breached check, identical response for existing email, audit entry `user.registered`.
3. **AUTH-02 verification**: email sender, 24 h link, second use refused, resend 3/hour (4th → 429), parallel resend test.
4. **AUTH-03 sign-in + lockout**: same message for unknown email and wrong password; 6th wrong password → locked, correct password refused during lock, alert email; 20/IP → Turnstile required; audit `auth.login_failed` / `auth.login`. Parallel test for the lock counter.
5. **Pages**: sign-up, sign-in, verify-email UI (Server Components, a small client form island, accessible errors), checked in the running app.
6. **Wrap-up**: risk register, `.env.example`, code review, PR.
