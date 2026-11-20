# AUTH-08 Guardian consent for under-18 students

> Executed inline (executing-plans), test-first.

**Goal:** An under-18 student invites a parent or guardian by email; the guardian opens the link, creates (or uses) a Parent account and approves. Until then, paid and sensitive features refuse with `403 CONSENT_REQUIRED`.

**Spec:** `docs/BACKEND_SRD.md` §3.3 step 4; AUTH-08 ("Consent record stores guardian user ID, timestamp, IP, policy version. Payment, uploads, bookings and internships are blocked by a policy guard until consent exists." Test: "Under-18 user without consent calls POST /payments/checkout: 403 CONSENT_REQUIRED"); RBAC-05 (link states pending/accepted/revoked); data model `guardian_links` (guardian_id, student_id, status, consent_at, policy_version); API `POST /guardians/invite`, `POST /guardians/consent/{token}`.

## Decisions (rulings the user can overrule)

1. **Invite link:** single-use, SHA-256-hashed token, valid **7 days** [TBC], newest invite only; a student can send **3 invites per hour** [TBC]; the guardian email can't be the student's own.
2. **Guardian proves the email by opening the link**, so a new Parent account made from it is created already confirmed (adult only: 18+). If an account with that email exists, the guardian must sign in as it first (we don't silently attach); a non-parent account (e.g. another student) can't approve.
3. **Approve = consent record** in `guardianLinks` (`guardianId`, `studentId`, `status: "accepted"`, `consentAt`, `ip`, `userAgent`, `policyVersion`), student status → `active`, student emailed, audited. Decline = no record, student emailed.
4. **Policy guard** `assertGuardianConsent(user, deps)`: a student whose status is `pending_guardian_consent` gets `CONSENT_REQUIRED` unless they have turned 18 since (then they're let through and moved to `active`). Payments, uploads, bookings and internships aren't built yet: each must call it (risk row).
5. **Revoking** a link (RBAC-05, 18+ students) and the parent dashboard come with the Parent area: not in this branch.
6. `GUARDIAN_POLICY_VERSION` in `src/config/legal.ts` [TBC], placeholder like the Terms version (R12).

## Tasks

- [ ] T1 Model + invite (`guardianInvites`, `guardianLinks`), `inviteGuardianDefinition` (access `authenticated`, only `pending_guardian_consent`). Tests: email sent with link; own email refused; 4th invite in an hour refused; only newest link works; non-minor refused.
- [ ] T2 Consent: `guardianInviteInfoDefinition {token}` (public: student first name, guardian email, expiry; 404 for bad/used/expired), `approveGuardianConsentDefinition {token, newAccount?}` (signed-in parent with the invited email, or new Parent account details), `declineGuardianConsentDefinition {token}`. Tests: new parent account created confirmed + approved + signed in; existing parent signed in approves; wrong account refused; under-18 guardian refused; used/expired token refused; record fields stored; student becomes active; emails; audit.
- [ ] T3 Policy guard + SRD acceptance test via a probe ("Under-18 user without consent … 403 CONSENT_REQUIRED"), turned-18 case.
- [ ] T4 Screens: student "Ask a parent" page in the portal (`/guardian`), guardian `/guardian-consent?token=` page; browser check.
- [ ] T5 Risk register, checks, review, PR.
