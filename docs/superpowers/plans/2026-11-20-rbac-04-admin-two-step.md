# RBAC-04 Two-step login (TOTP) for Admin and Super Admin

> Executed inline (executing-plans), test-first. Steps use `- [ ]`.

**Goal:** Admin and Super Admin can sign in with password + a 6-digit authenticator code (or a single-use recovery code). Until now they were refused outright.

**Spec:** `docs/BACKEND_SRD.md` RBAC-04 (line ~266): "Login for these roles cannot complete without a valid TOTP code. Recovery codes are single-use and hashed." Test: "Attempt admin login with correct password but no TOTP; access denied." Also §4.1 step 2, ADM (Super Admin "Super Admin login without TOTP is refused"), audit "MFA changes".

## Decisions (made for speed; each is a ledger ruling the user can overrule)

1. **Our own TOTP, not Better Auth's two-factor plugin.** The plugin stores recovery codes encrypted (reversible); the SRD says hashed (closes R10). RFC 6238: SHA-1, 6 digits, 30 s, ±1 step, computed from the **injected clock**; a used time step can't be reused (replay).
2. **Pending session, not a second cookie.** The password step creates the normal Better Auth session with `mfaVerifiedAt: null`. For MFA roles such a session counts as signed out everywhere except the new `mfa-pending` access rule. Verifying sets `mfaVerifiedAt`. A pending session older than 10 minutes ends.
3. **Enrol at first sign-in.** An admin without a factor gets the setup step after the password (setup key + `otpauth://` link, then confirm a code). We email "two-step login was turned on" so a stranger enrolling is noticed. No QR picture: drawing one needs a new package (approval + SkillSpector) — follow-up.
4. **Secrets encrypted at rest** (AES-256-GCM, key from `AUTH_SECRET` via HKDF). **10 recovery codes** of 10 random characters, stored as SHA-256 hashes (high-entropy, so a fast hash is enough), shown once.
5. **Wrong codes:** 5 per pending session → the session ends; they also count toward the AUTH-03 account lock (5 per 15 min).
6. **Google sign-in stays refused for MFA roles** (password + TOTP only).
7. **Reset MFA (Super Admin)** belongs to the admin console (not built) → risk row.

## Files

- Create `src/lib/auth/totp.ts` (+ `totp.test.ts`): `totpCode(secret: Buffer, step: number): string`, `verifyTotp(secret, code, now: Date, lastUsedStep: number | null): number | null` (returns the matched step), `newTotpSecret(): Buffer`, `base32(buf)`, `otpauthUri({ secret, account, issuer })`.
- Create `src/lib/auth/secret-box.ts` (+ test): `sealSecret(plain: Buffer, appSecret: string): string`, `openSecret(sealed: string, appSecret: string): Buffer`.
- Create `src/lib/auth/mfa.model.ts`: `MfaFactorModel` (`mfaFactors`: `_id` userId, `secretSealed`, `enabledAt | null`, `lastUsedStep | null`, `recoveryCodes: { hash, usedAt | null }[]`, `createdAt`, `updatedAt`).
- Modify `auth.ts` (session field `mfaVerifiedAt`), `session.ts` (MFA roles need `mfaVerifiedAt`; `mfaPending` lookup), `session-policy.ts` (`mfa_timeout`), `guard.ts` (`{ kind: "mfa-pending" }`).
- Create `src/features/auth/server/mfa-flows.ts`: `startMfaEnrollmentDefinition` → `{ setupKey, otpauthUri }`; `confirmMfaEnrollmentDefinition { code }` → `{ recoveryCodes, home }`; `verifyMfaDefinition { code } | { recoveryCode }` → `{ home }`.
- Modify `auth-flows.ts` sign-in: MFA roles keep the cookie and return `{ status: "mfa_required", step: "verify" | "enroll" }`; others `{ status: "signed_in", home }`.
- UI: `/two-step` page (enrol or verify), sign-in form follows `status`.
- Tests: `tests/integration/mfa.test.ts`.

## Tasks

- [ ] T1 TOTP + secret box (unit; RFC 6238 vector: secret "12345678901234567890", T=59 → 287082).
- [ ] T2 Pending sessions: model, session field, guard rule, sign-in change. Tests: "RBAC-04: admin login with correct password but no TOTP: access denied" (pending session can't reach `authenticated`/`permission` or admin pages); pending session older than 10 min ends.
- [ ] T3 Enrol + verify + recovery codes. Tests: enrol confirms with a valid code; wrong code refused; verify with TOTP; replayed code refused; recovery code works once; codes stored hashed; 5 wrong codes end the session; emails on enrol and recovery use; audit entries.
- [ ] T4 Screens + browser check.
- [ ] T5 Risk register (R10 closed; new: first-login enrolment, no QR, no MFA reset UI), lint/typecheck/test/build, review, PR.
