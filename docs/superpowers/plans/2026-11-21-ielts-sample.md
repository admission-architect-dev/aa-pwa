# Free IELTS Reading Sample Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a guest take a timed 13-question IELTS Reading sample, see their score, and create an account to unlock the answers, which records them as a lead (SRD Phase 0, MOCK-13).

**Architecture:** `src/features/mock-tests` holds versioned items, immutable test forms, attempts and a pure scorer that Phase 1 can reuse. Guests own an attempt through a random token in an httpOnly cookie, stored only as a hash. The public page is `/ielts-sample`; answers and explanations stay on the server until an account claims the submitted attempt.

**Tech Stack:** Next.js 16 (Cache Components), TypeScript, Zod 4, Mongoose 9, Vitest with `mongodb-memory-server`. No new packages.

**Spec:** `docs/BACKEND_SRD.md` section 4.8 (MOCK-01 to 06, 08, 10, 13, 14) and the decisions below.

## Global Constraints

- Answer keys and explanations never leave the server before submission (MOCK-02). Guests never receive them at all.
- The server owns the timer. `deadlineAt` comes from `deps.clock`; saves after deadline + 5 seconds return `409 SECTION_CLOSED` (MOCK-03).
- Text answers: trim, collapse whitespace, ignore case, accept listed variants (MOCK-05).
- Every item stores `origin`: `in_house`, `licensed` or `ai_reviewed`. A form with a missing origin can't go live (MOCK-14). No past-paper or commercial-book content.
- No band or "estimated band" appears anywhere in the sample (decision 3).
- Every action and route uses `defineAction`/`defineRoute`. Jobs use `JOB_SECRET` and are idempotent.
- Brand: Admission Architect only. Tests use fake content.

## Decisions (grilling, 2026-11-21)

1. One Academic Reading passage, 13 questions, 20 minutes. Types: True/False/Not Given, single choice, gap fill.
2. No sign-up to take it. Guests see "9 of 13" immediately. An account unlocks correct answers and explanations and records the lead with source `ielts_sample`.
3. No band. Show score and per-question-type results, then point to Phase 1 full mocks.
4. Claude drafts one original set, origin `ai_reviewed`. A named Admission Architect teacher must approve it. Until a live form exists, `/ielts-sample` says "coming soon".
5. Build versioned items, attempts, server timer, autosave, resume, scoring and answer hiding. Not now: admin question editor, section locking, integrity signals, analytics, AI grading. The approved sample is loaded by script.
6. One attempt per browser (secure cookie), Turnstile at start, 60 starts per IP per hour (changed from 5 on 2026-11-21 because event Wi-Fi shares one IP), one sample attempt per signed-in user. Unclaimed guest attempts are deleted after 30 days.

## Review Focus

1. Any response before claim containing `answerKey`, `accepted`, `explanation`, `difficulty` or `tags`, including Server Action payloads, page HTML and the guest result.
2. Another browser's attempt: guessed IDs, a stolen attempt ID without the cookie, or claiming an attempt already owned must return 404.
3. Time: saves after the deadline, a changed device clock, a closed tab, and returning after expiry (the attempt auto-submits with what was saved).
4. Double clicks and races: two starts, two submits, two claims, stale autosaves arriving out of order.
5. Sign-up on a different device from the test: the account still works, and the cookie's browser can claim later. A user with an existing lead keeps its source, UTM and consent.

---

### Task 1: Items, forms, attempts and the scorer

**Files:**
- Create: `src/features/mock-tests/constants/mock.constants.ts`, `schemas/mock.schema.ts`, `server/mock.model.ts`, `utils/score.ts`
- Test: `src/features/mock-tests/utils/score.test.ts`, `schemas/mock.schema.test.ts`

**Interfaces:**
- Produces: `MockItemModel` (`mockItems`, unique `{ itemKey, version }`), `MockFormModel` (`mockForms`, unique `{ formKey, version }`, one live per `formKey`), `MockAttemptModel` (`mockAttempts`)
- Produces: `scoreAttempt(items: ScorableItem[], answers: Record<string, string>): AttemptScore`, where `AttemptScore = { correct: number; total: number; byType: Record<MockItemType, { correct: number; total: number }> }`
- Produces: `formFileSchema`, `answerSchema`, `SAMPLE_FORM_KEY = "ielts-reading-sample"`, `SAMPLE_MINUTES = 20`, `SAVE_GRACE_SECONDS = 5`, `GUEST_ATTEMPT_DAYS = 30`, `SAMPLE_START_LIMIT_PER_HOUR = 60`

- [ ] **Step 1: Write failing tests** `MOCK-05 scores case, spacing and variants`, `MOCK-05 blank and unknown answers score zero`, `MOCK-05 scoring groups results by type`, `MOCK-14 rejects a form item without an origin`, `rejects a form that isn't exactly 13 items`.
- [ ] **Step 2: Run** `pnpm vitest run src/features/mock-tests`. Expected: FAIL, modules missing.
- [ ] **Step 3: Implement** constants, schemas, models and the pure scorer. Attempts store `formId`, `tokenHash`, `userId`, `startedAt`, `deadlineAt`, `answers` (`{ itemId, value, seq }[]`), `status`, `score`, `submittedAt`, `claimedAt`, `deleteAfter`, `utm`. Unique partial indexes: `tokenHash`, and `{ userId, formKey }`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `MOCK-01/05/14: items, forms, attempts and scoring`.

### Task 2: Start, autosave, submit and resume

**Files:**
- Create: `src/features/mock-tests/server/sample-attempts.ts`, `server/sample-queries.ts`, `server/actions.ts`
- Test: `tests/integration/ielts-sample.test.ts`

**Interfaces:**
- Consumes: Task 1 models and `scoreAttempt`; `verifyTurnstile`; `CookieJar`
- Produces: `startSampleDefinition` (`{ turnstileToken, utm? }` → `{ deadlineAt }`), `saveSampleAnswersDefinition` (`{ answers: { itemId, value, seq }[] }` → `{ saved }`), `submitSampleDefinition` (`{}` → `{ correct, total, byType }`)
- Produces: `getLiveSampleForm()` (cached, tag `mock-sample`, no answers) and `getSampleAttemptView(cookies, user)`

- [ ] **Step 1: Write failing tests** `MOCK-02 no response contains answer data`, `MOCK-03 rejects a save after deadline plus grace`, `MOCK-04 keeps the newest answer when saves arrive out of order`, `MOCK-04 resumes with saved answers and the original deadline`, `expired attempt auto-submits on read`, `MOCK-08 parallel starts create one attempt`, `repeat submit returns the same score`, `start with no live form returns NOT_FOUND`, `a wrong cookie gets NOT_FOUND`, `start needs a passed security check`.
- [ ] **Step 2: Run** `pnpm vitest run tests/integration/ielts-sample.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The cookie holds 32 random bytes; only its SHA-256 is stored. Cookie is httpOnly, SameSite=Lax, Secure outside development, 30 days. An existing attempt is returned by the handler before Turnstile is checked. Item IDs in a save must belong to the form; values are trimmed and capped at 100 characters.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `MOCK-02/03/04/08: sample attempts with a server timer`.

### Task 3: Claim, lead capture and cleanup

**Files:**
- Create: `src/features/mock-tests/server/sample-claim.ts`, `server/sample-cleanup.ts`, `src/app/api/v1/jobs/mock-sample-cleanup/route.ts`
- Modify: `src/features/leads/constants/lead.constants.ts` (add source `ielts_sample`, activity `sample_completed`)
- Test: extend `tests/integration/ielts-sample.test.ts`

**Interfaces:**
- Produces: `claimSampleDefinition` (authenticated, `{}` → full review with answers and explanations), `sampleCleanupJobDefinition`

- [ ] **Step 1: Write failing tests** `MOCK-13 guest attempt attaches to the new account`, `MOCK-13 claim creates a converted ielts_sample lead without marketing consent`, `LEAD-05 an existing lead keeps its source, UTM and consent`, `parallel claims attach once`, `a user with a sample keeps it and the guest copy is discarded`, `staff accounts claim without creating a lead`, `cleanup deletes only unclaimed attempts past 30 days`, `cleanup needs the job secret and is safe to repeat`.
- [ ] **Step 2: Run** the test file. Expected: FAIL.
- [ ] **Step 3: Implement.** Claim atomically on `{ tokenHash, userId: null, status: "submitted" }`. A new lead has `contactConsent: false` and `marketingConsent: false`, because taking a sample isn't consent to be contacted. Clear the cookie after a successful claim. The cleanup job uses `deps.clock`.
- [ ] **Step 4: Run** the test file. Expected: PASS.
- [ ] **Step 5: Commit** `MOCK-13: claim sample results and capture the lead`.

### Task 4: Load and approve the sample content

**Files:**
- Create: `scripts/load-ielts-sample.mts`, `content/ielts-sample/reading-01.json`, `src/features/mock-tests/server/load-form.ts`
- Test: extend `tests/integration/ielts-sample.test.ts`

**Interfaces:**
- Produces: `loadSampleForm(file: FormFile, approval: { reviewer: string } | null, deps): Promise<{ formId: string; version: number; status: "draft" | "live" }>`

- [ ] **Step 1: Write failing tests** `MOCK-01 loading without a reviewer stays draft`, `MOCK-01 an approved load retires the old form and old attempts keep their version`, `MOCK-14 refuses a form without origins`, `reloading unchanged content is a no-op`.
- [ ] **Step 2: Run** the test file. Expected: FAIL.
- [ ] **Step 3: Implement** the loader and script: `pnpm tsx scripts/load-ielts-sample.mts --reviewer "<name>"` publishes; with no flag it loads a draft.
- [ ] **Step 4: Draft** one original passage with 13 questions, avoiding invented statistics and any real exam text. The file is marked `ai_reviewed` only as a target: it stays draft until the teacher approves it.
- [ ] **Step 5: Run** the test file. Expected: PASS.
- [ ] **Step 6: Commit** `MOCK-01/14: load reviewed sample content`.

### Task 5: The public test experience

**Files:**
- Create: `src/app/(public)/ielts-sample/page.tsx`, `loading.tsx`, `src/features/mock-tests/components/sample-intro.tsx`, `sample-test.tsx`, `sample-result.tsx`, `sample-review.tsx`
- Modify: `src/constants/navigation.ts`, `src/app/sitemap.ts`, `src/app/(portal)/dashboard/page.tsx` (a "see your IELTS answers" link while a claimable attempt exists)
- Test: `src/features/mock-tests/components/sample-test.test.tsx`

- [ ] **Step 1: Write failing tests** `shows coming soon without a live form`, `timer is computed from the server deadline`, `answers autosave with increasing sequence numbers`, `guest result shows score and no band`, `offline saves retry on reconnect`.
- [ ] **Step 2: Run** the test file. Expected: FAIL.
- [ ] **Step 3: Implement** a phone-first layout: passage and questions stack on phones and sit side by side on desktop. Use labelled controls, a polite timer announcement at 5 and 1 minutes, and an "estimated practice score, not an official IELTS result" notice.
- [ ] **Step 4: Run** tests, then check in the browser at phone and desktop width: take, close and resume, let it expire, submit, sign up, claim.
- [ ] **Step 5: Commit** `MOCK-13: public IELTS sample`.

### Final checks

- [ ] Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build`.
- [ ] Whole-branch review by one fresh reviewer, then fix Critical and Important findings with RED→GREEN tests.
- [ ] Update `docs/RISK-REGISTER.md`, including the new cleanup job under R49.
