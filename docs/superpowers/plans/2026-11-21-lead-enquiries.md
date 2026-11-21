# LEAD Enquiries and Waitlist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Capture enquiries and waitlist sign-ups, let staff work them against a 24-hour promise, and link them to student accounts (LEAD-01 to LEAD-05).

**Architecture:** `src/features/leads` holds schemas, models, services and UI. Public and staff mutations are `defineAction`s; the alert job and one-click unsubscribe are `defineRoute`s. Emails run through `ctx.defer`, so public answers don't reveal whether a lead already existed.

**Tech Stack:** Next.js 16 (Cache Components), TypeScript, Zod 4, Mongoose 9, Resend sender (`deps.email`), Cloudflare Turnstile, Vitest with `mongodb-memory-server`.

**Spec:** `docs/BACKEND_SRD.md` section 4.3, plus decisions below. Earlier reference code (adapt, don't copy blindly): `TAA Backend/src/features/leads`.

## Global Constraints

- Destinations: UK, US, Canada, Australia, Europe, Other. Levels: Bachelors, Masters, PhD.
- Message max 2,000 characters, HTML stripped. Rate limit 5 per IP per hour. CAPTCHA verified on the server; missing token → 400.
- Status: new → contacted → qualified → converted, or lost (reason required).
- SLA due = submission + 24 hours. Alert job every 15 minutes flags leads still `new` after 20 hours.
- Same email within 30 days updates the lead and adds an activity entry.
- Marketing consent is stored separately from service contact.
- Business timers use `deps.clock`. Trim and normalise before validating. Collections are camelCase: `leads`, `leadActivities`.
- Brand is Admission Architect only. Unknown fields are rejected. Never log lead contact details.

## Decisions (grilling, 2026-11-21)

1. This branch ships LEAD-01 to LEAD-05, including the staff inbox.
2. Assignment: round-robin across active Mentors; no mentors → unassigned in the Admin inbox.
3. Admin and Super Admin see all leads (`/admin/leads`); Mentors see only theirs (`/mentor/leads`, other leads → 404).
4. Alert job: secret-protected, idempotent `POST /api/v1/jobs/lead-sla`, called by an external scheduler for now. Emails all active Admins and Super Admins, once per lead.
5. One required contact checkbox; one optional, unticked marketing checkbox.
6. Waitlist: short form (name, email, destination, consents), same `leads` collection, `source: "waitlist"`, `level: null`, no message. Enquiries: `source: "enquiry"` on `/contact`.
7. Repeat within 30 days: add activity, keep an open lead's timer, reopen `lost` with a fresh timer, leave `converted` alone, at most one confirmation per email per 24 hours.

## Review Focus

1. A stranger resubmits someone else's email: stored name, phone and consent must not change; the new values go only on the activity entry, and an unsubscribe can't be undone.
2. Two simultaneous submissions for one email: exactly one current lead, two activity entries.
3. Lead text containing `=cmd|...` or `<script>` exported or shown to staff: no HTML, and CSV cells can't run as formulas.
4. A Mentor guesses another lead's ID (view, status, activity): 404, no data.
5. The job runs twice, or two runs overlap: each overdue lead alerts once; an email failure is logged and doesn't stop other leads.

---

### Task 1: Lead data, schemas and public submission (LEAD-01, LEAD-02)

**Files:**
- Create: `src/features/leads/constants/lead.constants.ts`, `schemas/lead.schema.ts`, `server/lead.model.ts`, `server/lead-submit.ts`, `server/actions.ts`, `src/lib/text/plain-text.ts`
- Test: `src/features/leads/schemas/lead.schema.test.ts`, `tests/integration/leads.test.ts`

**Interfaces:**
- Produces: `enquirySchema`, `waitlistSchema`; `LeadModel`, `LeadActivityModel`; `submitLeadDefinition`, `joinWaitlistDefinition` (both return `{ status: "received" }`); `toPlainText(value: string): string`.

- [ ] **Step 1: Write failing tests** named for: missing CAPTCHA → 400; 6th submission per IP → 429; `<script>` stored with no tags; two submissions → one lead, two activities; Review Focus 1 and 2; `lost` reopens with due = now + 24h; open lead keeps `slaDueAt`; `converted` stays; a new lead after 30 days; identical response for new and repeat.
- [ ] **Step 2: Run `pnpm vitest run tests/integration/leads.test.ts`.** Expected: FAIL (module not found).
- [ ] **Step 3: Implement.** Keep one current lead per email with a unique partial index on `currentEmail`; a lead older than 30 days clears it in the same transaction as the new lead. Retry once on a duplicate-key or transient transaction error. Write `lead.created` / `lead.resubmitted` audit entries with no contact details.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `LEAD-01/02: enquiries, waitlist and duplicate merging`.

### Task 2: Assignment and confirmation emails

**Files:**
- Create: `src/features/leads/server/lead-assignment.ts`, `server/lead-emails.ts`
- Modify: `server/lead-submit.ts`
- Test: `tests/integration/leads.test.ts`

**Interfaces:**
- Produces: `assignNextMentor(deps): Promise<string | null>`; `sendLeadConfirmation(lead, deps)`, `notifyLeadOwner(lead, deps)`.

- [ ] **Step 1: Write failing tests:** three leads rotate across two mentors; 10 parallel leads split 5/5; suspended mentors skipped; no mentors → `ownerId: null`; two submissions in 24h → one confirmation; a failed email leaves the lead saved.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Atomic `$inc` counter in a `leadAssignment` document, modulo active mentors sorted by `_id`. Per-email throttle with `hitRateLimit` (1 per 24h). Send through `ctx.defer`.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `LEAD-01: round-robin assignment and confirmation emails`.

### Task 3: Staff inbox and status changes

**Files:**
- Create: `src/features/leads/server/lead-staff.ts`, `components/lead-table.tsx`, `components/lead-detail.tsx`
- Create: `src/app/(mentor)/mentor/leads/page.tsx`, `src/app/(admin)/admin/leads/[id]/page.tsx`, `src/app/(mentor)/mentor/leads/[id]/page.tsx`
- Modify: `src/app/(admin)/admin/leads/page.tsx`, `src/constants/navigation.ts`, `server/actions.ts`
- Test: `tests/integration/leads.test.ts`

**Interfaces:**
- Produces: `listLeadsDefinition`, `getLeadDefinition`, `changeLeadStatusDefinition` (`lead:read` / `lead:update`); `LeadStaffView` with `isOverdue`.

- [ ] **Step 1: Write failing tests:** signed-out 401; student 403; Review Focus 4; illegal transition 409 `INVALID_STATE`; `lost` without a reason 400; admin sees all; filters by status and source; cursor pagination; status change writes activity and audit.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** using `lib/pagination/cursor.ts`. Ownership scope: Admin/Super Admin all; otherwise `ownerId === user.id`.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `LEAD-03: staff inbox, ownership and status workflow`.

### Task 4: SLA alert job (LEAD-03)

**Files:**
- Create: `src/lib/access/job-secret.ts`, `src/features/leads/server/lead-sla.ts`, `src/app/api/v1/jobs/lead-sla/route.ts`
- Modify: `src/lib/access/guard.ts`, `src/config/env.ts`, `src/config/env.test.ts`, `.env.example`
- Test: `tests/integration/leads.test.ts`

**Interfaces:**
- Produces: `AccessRule` kind `{ kind: "job" }`; env `JOB_SECRET` (at least 32 characters, required in staging and production); `runLeadSlaCheck(deps): Promise<{ alerted: number }>`.

- [ ] **Step 1: Write failing tests:** wrong or missing secret 401 before any database work; backdated lead alerts on the next run; lead at 19h59m doesn't alert; Review Focus 5; an emailed admin list excludes suspended accounts.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** `Authorization: Bearer` compared with `timingSafeEqual` on SHA-256 digests. Claim each lead atomically with `slaAlertedAt`.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `LEAD-03: secret-protected SLA alert job`.

### Task 5: Consent, unsubscribe and campaign export (LEAD-04)

**Files:**
- Create: `src/features/leads/server/lead-consent.ts`, `src/app/api/v1/leads/unsubscribe/route.ts`, `src/app/(public)/unsubscribe/page.tsx`, `src/app/api/v1/admin/leads/export/route.ts`
- Test: `tests/integration/leads.test.ts`

**Interfaces:**
- Produces: `unsubscribeToken(leadId, env)`, `unsubscribeLeadDefinition`, `marketingAudience(): AsyncIterable<LeadExportRow>`.

- [ ] **Step 1: Write failing tests:** a valid signed token unsubscribes immediately and repeat use is safe; a tampered token changes nothing; unsubscribed lead is absent from the export; a public resubmission can't turn marketing back on; Review Focus 3; export needs `lead:read` and Admin role, and is audited.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** HMAC token derived from `AUTH_SECRET` with a purpose label. The page confirms on click (mail scanners open links); `POST` supports one-click `List-Unsubscribe-Post`.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `LEAD-04: marketing consent, unsubscribe and export`.

### Task 6: Link leads to accounts (LEAD-05)

**Files:**
- Create: `src/features/leads/server/lead-conversion.ts`
- Modify: email verification and Google account completion flows in `src/features/auth/server/`
- Test: `tests/integration/leads.test.ts`

**Interfaces:**
- Produces: `convertLeadForVerifiedUser(user: { id: string; email: string }, deps): Promise<void>`.

- [ ] **Step 1: Write failing tests:** registering and verifying with a lead's email sets `converted` and `userId` and keeps the original UTM; an unverified sign-up converts nothing; a lead failure doesn't block account verification.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** by calling it from each path that confirms an email; catch and log failures.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `LEAD-05: link verified accounts to their lead`.

### Task 7: Public forms and finish

**Files:**
- Create: `src/features/leads/components/enquiry-form.tsx`, `waitlist-form.tsx`
- Modify: `src/app/(public)/contact/page.tsx`, the home page call to action, `docs/RISK-REGISTER.md`

- [ ] **Step 1: Build forms** with `TextField`, `FormAlert` and Turnstile; read UTM values from the URL on the client; keep the pages prerendered.
- [ ] **Step 2: Verify in the running app:** submit, confirmation email, inbox, status change, unsubscribe, phone and desktop widths, no console errors.
- [ ] **Step 3: Update the risk register:** unconfirmed marketing opt-in, `[TBC]` assignment rules, external scheduler, Turnstile live keys.
- [ ] **Step 4: Run** `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` with `APP_ENV=test`. Expected: all pass.
- [ ] **Step 5: Commit** `LEAD-01: public enquiry and waitlist forms`.
