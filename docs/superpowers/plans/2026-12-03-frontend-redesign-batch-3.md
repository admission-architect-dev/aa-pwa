# Frontend redesign batch 3: student portal — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the student portal the approved look: a navy sidebar on desktop, a bottom tab bar on phones, a header with the student's name and notifications, the seven mockup screens restyled, and every other portal page on the same shell and shared parts.

**Architecture:** A new `StudentShell` replaces `AppShell` for the portal only (admin, mentor and partner keep `AppShell` until their batches). The shell renders at once. The name and unread count stream in from existing server functions (`getOwnProfile`, `countUnread`) inside `<Suspense>`, so no new queries or server code. Each mockup screen is restyled inside its existing feature component; data comes only from the DTOs those components already receive. Parts of a mockup with no data behind them are left out and listed below.

**Tech Stack:** Next.js 16.4 App Router (Cache Components, Partial Prefetching), React 19.3, Tailwind 4.3, the batch 1 UI kit, Vitest with `renderToStaticMarkup`. No new packages.

**Spec:** `docs/design/README.md`; `docs/design/screens/A-Dashboard.dc.html`, `A-Phone.dc.html`, `Student-Applications.dc.html`, `Student-Documents.dc.html`, `Student-Finder.dc.html`, `Student-Assistant.dc.html`, `Student-Internship.dc.html`; `docs/QA_TEST_PLAN.md` (on `origin/main`).

**Branch:** `feat/frontend-redesign-student-portal`, from `feat/frontend-redesign-public-pages`.

## Global Constraints

- Look, layout and copy only. No edits to server actions, route handlers, `src/features/*/server`, `src/lib`, models, auth, payments or access checks (`SessionGate`, `requireUser`, proxy).
- Every behaviour, permission and validation message stays as it is. Forms keep their actions, field names and error text.
- No invented figures, names, dates or testimonials. Mockup sample values (`[University A]`, "6/10", "Thu 4 Dec") are never hard-coded; real data or nothing.
- Mobile first: 390 px with no sideways scroll; touch targets ≥ 44 px; status always a word (`StatusPill`), never colour alone; times in Pakistan time as today (QA #11).
- Students never see fee sources or "checked" dates (CLAUDE.md product rules, QA #13).
- AI answers keep "From our guide: …" / "General answer, not from our guides".
- Mock and AI scores stay labelled as estimates.
- Don't reopen QA bugs: #8 (wrong-role pages), #10 (dashboard vs documents count), #11 (Pakistan time), #13 (fee checked), #21 (error clears), #26 (learning space link), #5 and #29 (upload rules, PR #64).

## Review Focus

1. **Parent accounts** use the same portal (`/dashboard` shows `ParentHome`, `/guardian`). The shell, tab bar and header must work for a parent, with no student-only links that 404 for them. Tested in Task 1.
2. **Long names and many notifications**: a 40-character name or 120 unread must not break the 390 px header. Tested in Task 1.
3. **Empty states**: a new student has no applications, documents, sessions, scores or internships. Every restyled card needs a real empty state, not a blank box. Tested per task.
4. **Signed-out or wrong role**: the shell must not render a name or count before `SessionGate` has passed. Checked in Task 1 by keeping the name inside the gated `<Suspense>`.
5. **Long tables on phones**: the applications table must become stacked cards at 390 px, not scroll sideways. Tested in Task 3.

---

### Task 0: Bring in `origin/main` (needs your OK)

`origin/main` has PR #50 (QA plan) and #64 (teen uploads wait for parent approval, honest upload limit). #64 edits `src/app/(portal)/documents/page.tsx`, which Task 4 restyles. Merge `origin/main` into this branch before Task 4, so the restyle starts from the fixed page and doesn't fight it later.

### Task 1: Student portal shell

**Files:**
- Create: `src/components/layout/student-shell.tsx` (navy sidebar from `lg`, top bar plus bottom tab bar below `lg`, "More" sheet)
- Create: `src/features/auth/components/portal-account.tsx` (server, inside `<Suspense>`: name and initials from `getOwnProfile`, unread count from `countUnread`, both existing)
- Modify: `src/features/auth/components/signed-in-area.tsx` (accept an optional `shell` so the portal can use `StudentShell`; other areas unchanged)
- Modify: `src/app/(portal)/layout.tsx` (pass the student shell)
- Modify: `src/constants/navigation.ts` (add `PORTAL_PRIMARY_NAV`, `PORTAL_TABS`, `PORTAL_MORE_NAV`; `PORTAL_NAV` kept for anything that still uses it)
- Test: `src/components/layout/student-shell.test.tsx`

Sidebar (Architect Navy, from the mockup): Home `/dashboard`, Applications `/command-center`, Universities `/university-finder`, Documents `/documents`, Test prep `/mock-tests` (see decision 2), Mentors `/mentorship`, Internships `/internships`, AI assistant `/ai-assistant`. Then a smaller "More" list (Career test, AI tutor, Speaking practice, Services, Payments, Notifications, Profile, Settings, Help) and Sign out. Phone tab bar: Home, Apply, Docs, Prep, More; More opens a sheet with every other link and Sign out. Header: date, bell link to `/notifications` reading "Notifications, 3 unread" for screen readers with a visible count, initials linking to `/profile`.

- [ ] Tests: the active link has `aria-current="page"`; every `PORTAL_NAV` destination is reachable from the sidebar or the More sheet; tab bar links ≥ 44 px; the bell's accessible name includes the count in words; a 40-character name truncates without overflow; parent role shows no student-only links that 404 for them.
- [ ] Implement, verify at 390 and 1440, commit `Redesign: student portal shell`.

### Task 2: Dashboard (A-Dashboard, A-Phone)

**Files:** `src/features/dashboards/components/dashboard-views.tsx` (restyle `StudentHome` and `ParentHome`), `src/app/(portal)/dashboard/page.tsx` (greeting header instead of `PageHeader`), test `dashboard-views.test.tsx`.

From `StudentDashboard` as it is: greeting "Good morning, {first name}" with today's date (Pakistan time); "What's next" from `nextSteps` (label plus link, no due tags); deadlines from `deadlines` with "In N days" as words; Applications card with `total`, `submitted`, `offers` counts and "View all"; Documents ring `approved/required` with the same words as today (QA #10 stays as it is: the counts come from the server); "Next session" from `sessions[0]` (name, time, with whom; link to `/mentorship`); Test scores from `scores`, labelled "Estimates, not official results"; internships list; "Ask the assistant" as a link to `/ai-assistant` (decision 3). `ParentHome` gets the same cards for each child.

- [ ] Tests: empty dashboard shows an empty state in each card; scores carry the estimate label; no mockup sample values appear.
- [ ] Implement, verify, commit `Redesign: student dashboard`.

### Task 3: Applications (`/command-center`, Student-Applications)

**Files:** `src/features/applications/components/application-views.tsx` (and `application-forms.tsx` only for layout classes), test `application-views.test.tsx`.

List page: header with "Add application" (existing form), four summary tiles counted from the list (Planning, Documents pending, Submitted, Offers), the table from `ApplicationSummary` (university and course, country and route, intake, deadline with "In N days" in words, documents `done/total` bar, status pill, Open). At phone width the table becomes stacked cards. Detail page (`/command-center/[id]`): "What's missing" from `checklist` and "Status history" from `application.history`, styled like the mockup. These panels stay on the detail page, because the list's data doesn't include them.

- [ ] Tests: status pills carry words; offers note kept; stacked layout has no table overflow at 390.
- [ ] Implement, verify, commit `Redesign: applications tracker`.

### Task 4: Documents (Student-Documents)

**Files:** `src/app/(portal)/documents/page.tsx` (after Task 0), `src/features/document-vault/components/document-controls.tsx` (layout only), test.

Header with the approved/required ring and storage "X MB of Y MB" (from `usedBytes`/`quotaBytes`); "forms to sign" banner linking to `/documents/forms` (existing page); sections grouped by `section`; each row: title, required/optional and private (high sensitivity), file name and date, status pill (Missing, In review, Approved, Changes requested) and the existing Upload/View controls. The existing privacy paragraph stays as written (see decision 4).

- [ ] Tests: every row has a status word; upload limits text comes from the item (`maxMb`, `allowed`), not hard-coded.
- [ ] Implement, verify, commit `Redesign: document vault`.

### Task 5: University finder (Student-Finder)

**Files:** `src/features/university-finder/components/finder-search.tsx`, `course-card.tsx`, test `course-card.test.tsx`.

Search form in one row on desktop; result count; Reach/Target/Safe as `StatusPill`-style words; course cards per mockup (name, fit, university, city, length, intakes, reasons, yearly fee, Shortlist and Details). Remove the "Fee checked" date and the fee-source link from the student card (QA #13). Keep "Check current fee" as a plain note. Footer line "Fees change. Always check the current fee with the university before you apply." No card photos (courses have no images).

- [ ] Tests: the student card never renders `sourceUrl` or `verifiedOn`; fit is a word.
- [ ] Implement, verify, commit `Redesign: university finder`.

### Task 6: AI assistant (Student-Assistant)

**Files:** `src/features/knowledge-base/components/assistant-chat.tsx`, `assistant-message.tsx` (layout only), existing `assistant-message.test.tsx` extended.

Chat bubbles per mockup (student right, assistant left with the emblem), the source label as a chip above each answer, "Read the full guide" where the answer has a guide link, "Ask a counsellor about this chat" (existing), header links to My chats and Questions to counsellors (existing routes), the disclaimer line under the input. Labels stay exactly as today.

- [ ] Tests: existing label tests still pass; both labels render in the new layout.
- [ ] Implement, verify, commit `Redesign: AI assistant`.

### Task 7: Internship, enrolled view (Student-Internship)

**Files:** `src/features/internships/components/internship-views.tsx` (`StudentEnrolment` only), `internship-forms.tsx` (layout only), test.

Header card with status pill, programme title and the programme fields the view already has; four tiles (Tasks accepted, Attendance with "need N%", On time, Status); tasks list with status pills and the existing submit form inline; the at-risk message kept; "Learning space and live sessions" link kept exactly as today (QA #26); announcements and supervisor messages with "Keep contact here. Programme managers can see these messages." No hero photo (programmes have none).

- [ ] Implement, verify, commit `Redesign: internship enrolment view`.

### Task 8: Every other portal page

Profile, settings, payments (and order, sandbox), mock tests (and attempt), test prep, speaking (and attempt), career test, mentorship (and booking, mentor), services (and request), help, notifications, guardian, AI assistant history and tickets, documents forms, finder saved and shortlist, internships home, programme and application. These pages get the new shell, `PageHeader` restyle, shared `Card` / `StatusPill` / `EmptyState` / `FormAlert` and table styles. The fixes are only what's needed at 390 px (overflow, touch targets, status words), with no layout redesign.

**Files:** `src/components/layout/page-header.tsx`, `src/components/feedback/empty-state.tsx`, `form-alert.tsx`, a shared table style in `src/components/ui/table.ts`, then per-page fixes found in Task 9.

- [ ] Commit per group: `Redesign: shared page header, empty state, alerts, tables`, then `Redesign: portal pages fixes (…)`.

### Task 9: Verify

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- [ ] Log in as a test student (needs the database, decision 5) and open every portal page at 390 and 1440 px: no sideways scroll, targets ≥ 44 px, statuses in words, no console errors; also as a parent for `/dashboard` and `/guardian`.
- [ ] Small commits; no push.

## Mockup parts with no data (left out; for you to decide)

| Screen | Mockup shows | Why it's left out |
|---|---|---|
| Dashboard | "2 of 5 steps done" progress bar | `nextSteps` has no total or done count |
| Dashboard | Urgency tags ("Due in 3 days", "This week") and a sentence per step | Steps have only a label and a link |
| Dashboard | List of three applications with statuses | The dashboard gets counts only (`total`, `submitted`, `offers`) |
| Dashboard | Documents "2 in review, 2 missing" | Only `approved` and `required` are provided |
| Dashboard / phone | "Join call" and "Reschedule" on the next session | Sessions have no join link; the card links to `/mentorship` |
| Dashboard | IELTS scores per skill (Listening 7.0 …) | `scores` has one score per exam |
| Sidebar | "Your counsellor usually replies within a day." | No data behind the claim; the card says "Ask a counsellor" and links to Questions to counsellors |
| Applications | "What's missing" and "Status history" on the list page | Only in the per-application detail; shown there |
| Finder | Course photos | Courses have no images |
| Finder | "you have a 6.5 mock" in reasons | Reasons come from the server as they are |
| Internship | Hero photo | Programmes have no image |
| Internship | "Certificate: available after 31 Jan" tile | Not in the enrolment view; the existing Status tile stays |

## Backend items found (not changed here)

1. **Fee source reaches students' browsers.** `StudentCourse.tuition` includes `sourceUrl` and `verifiedOn` (`university-finder/server/universities.ts`). Task 5 stops showing them, but they are still sent to the student's browser. The student shortlist export (CSV and PDF) has "Fee source" and "Fee checked on" columns, and the AI explanation payload includes `feeCheckedOn`. All three break the product rule; fixing them is server work (QA #13).
2. **Virus check claim.** The documents page says "Files are checked for viruses", while QA item 10 / R77 says there is no real scanner yet. The copy is kept as it is (decision 4).

## Decisions (settled 2026-12-03)

1. `origin/main` merged into this branch before the documents restyle (done, `6ce7589`).
2. "Test prep" links to `/mock-tests`; AI tutor and Speaking sit under More.
3. "Ask the assistant" on the dashboard is a link styled like the box (no prefill).
4. Documents wording: the virus-checked claim goes. Mentors (when shared) and our admin team can also see files, so the line is just "Your files are stored securely." The accurate sentence about who sees passports, IDs and bank documents stays.
5. Database fixed on the developer's side. The developer signs in as the test student in the preview pane (no passwords in chat) and creates the parent account when asked.
6. Fee-source server leaks are QA item #36 (High, backend, Ibrahim) on `docs/qa-finder-note`. This batch hides them on the finder card only.
7. The "left out" table is approved.

## Status (complete, 2026-12-04)

All tasks done on `feat/frontend-redesign-student-portal` (not pushed):

- Task 0: `origin/main` merged (`6ce7589`).
- Task 1: student portal shell (`e57011f`), then role-aware menu for parents (`d298246`): no Applications for parents; their phone tabs are Home, Forms, Docs, Payments, More.
- Tasks 2-7: dashboard (`955020c`), applications (`8ea0bc9`), documents with the new privacy wording (`d708d4a`), finder with fee sources hidden from students (`3453d93`), AI assistant (`26a29d8`), internship enrolment (`6a52157`, `7f61f8f`, `282d008`).
- Task 8: shared page header, empty state, alerts (`0789a80`) and the 390 px sweep fixes (`0645266`).
- Task 9: checked signed in at 390 and 1440 px as the test student (every portal page without an id, plus the seeded applications, finder results, internship enrolment, programme and learning space) and as a parent (dashboard with a linked child, every menu link).
- Test data: `scripts/seed-dev-portal.mts` (aa_dev only).

Not checked in the browser (no data for them): mentor booking, mock-test and speaking attempts, order and sandbox payment, counsellor ticket, signed form, mentor profile. They use the shared shell and parts covered above.

QA items logged on `docs/qa-finder-note`: #36 (High, fee sources still reach students server-side) and #37 (Low, parent sees student wording on /guardian).
