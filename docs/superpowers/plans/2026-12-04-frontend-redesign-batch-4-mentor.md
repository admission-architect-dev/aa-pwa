# Frontend redesign batch 4: mentor pages — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the mentor area the approved look: the same navy portal shell as students (with the mentor menu), the mentor dashboard (`Mentor-Dashboard.dc.html`), availability (`Mentor-Availability.dc.html`), and every other mentor page on the shared parts.

**Architecture:** Generalise batch 3's `StudentShell` into one `PortalShell` used by the student and mentor areas, with the menu chosen by role through the existing `portalNavFor` (a mentor branch from `MENTOR_NAV`, which already matches the mockup's sidebar exactly). Admin and partner keep `AppShell` until their batches. Mentor screens are restyled inside their existing feature components; data only from the DTOs they already receive (`CounsellorDashboard`, `getMentorProfile`, lead, booking and student views).

**Tech Stack:** Next.js 16.4 App Router, React 19.3, Tailwind 4.3, the batch 1 UI kit and batch 3 portal parts (`StatusPill`, `Card`, `PageHeader`, `EmptyState`, `FormAlert`), Vitest with `renderToStaticMarkup`. No new packages.

**Spec:** `docs/design/README.md`, `docs/design/screens/Mentor-Dashboard.dc.html`, `docs/design/screens/Mentor-Availability.dc.html`, `docs/QA_TEST_PLAN.md`.

**Branch:** `feat/frontend-redesign-mentor`, from `feat/frontend-redesign-student-portal`.

## Global Constraints

- Look, layout and copy only. No edits to server actions, route handlers, `src/features/*/server`, `src/lib`, models, auth, payments or access checks (`requirePermission("mentor:…")`, `SessionGate`).
- Every behaviour, permission and validation message stays. Forms keep their actions, fields and error text (QA #17: the "end must be after the start" message stays).
- No invented figures, names or dates; mockup samples (`[Student name]`, "2", "6 h left") are never hard-coded.
- Mobile first: 390 px, 44 px targets, statuses in words, times in the mentor's time zone or Pakistan time as today (QA #11).
- Students' private notes and partner/commission data never shown; under-18 rules unchanged.
- Don't reopen QA bugs: #16 (mentor pages loading), #17 (availability save), #11 (times).

## Review Focus

1. **A mentor with nothing yet** (no sessions, leads, documents, students): every dashboard card needs a real empty state. Tested in Task 2.
2. **Long weekly-hours lists at 390 px** (several rows a day): the hours editor must stack without sideways scroll. Checked in Task 3.
3. **Student shell unchanged**: generalising the shell must not change the student or parent menus (batch 3 tests keep passing).
4. **Role mix-ups**: a mentor's menu never shows student pages, and vice versa. Tested in Task 1.
5. **Time zones**: session times on the dashboard keep the existing formatting.

---

### Task 1: Shared portal shell for mentors

**Files:** rename `src/components/layout/student-shell.tsx` to `portal-shell.tsx` (`PortalShell`, keeping `PortalSidebarNav` and the skeletons); `src/constants/navigation.ts` (`portalNavFor("mentor")`: primary = `MENTOR_NAV` minus Help, more = Help, tabs = Dashboard, Leads, Bookings, Students, More); `src/components/navigation/portal-nav-icons.tsx` (mentor icons); `src/features/auth/components/signed-in-area.tsx` (`shell="portal"` for student and mentor); `src/app/(mentor)/layout.tsx`; tests updated.

The "Ask a counsellor" card stays student-only. The sidebar's area label reads "Mentor" for mentors (mockup).

- [x] Tests: the mentor menu has exactly the `MENTOR_NAV` pages; no `/dashboard` or `/command-center` student links; student and parent menus unchanged.
- [x] Commit `Redesign: mentor area uses the portal shell`.

### Task 2: Mentor dashboard (Mentor-Dashboard)

**Files:** `src/features/dashboards/components/dashboard-views.tsx` (`CounsellorHome` only), `src/app/(mentor)/mentor/dashboard/page.tsx` (greeting header with first name and date; "Edit availability" button), test.

From `CounsellorDashboard` as it is: four tiles counted from the lists (Sessions today, Enquiries to answer with the soonest "N h left", Documents to approve, Your students); "Today's sessions" (time, student, session name, link to the booking); "Documents to approve" (document title from the catalogue, student, Open goes to the student's page); "New enquiry" cards (name, hours left as a pill in words, Reply links to the lead); "Student deadlines (next 14 days)" with "In N days" pills; inactive students flagged in words.

- [x] Tests: empty state per card; hours left and days left as words; no sample values.
- [x] Commit `Redesign: mentor dashboard`.

### Task 3: Availability (Mentor-Availability)

**Files:** `src/app/(mentor)/mentor/availability/page.tsx`, `src/features/bookings/components/booking-forms.tsx` (`MentorProfileForm`, `TimeOffForm`, `RemoveTimeOffButton`: layout only), test.

Three cards as in the mockup: "Profile students see" (headline, about you, countries as removable chips; the existing fields), "Weekly hours" (time zone, one row per day with its time ranges and "+ Add", "Not available" when empty), "Time off" (list with Remove, "+ Add time off"). The not-listed notice becomes a warning banner. "Save profile and hours" stays one button.

- [x] Tests: the form keeps its field names; errors still show.
- [x] Commit `Redesign: mentor availability`.

### Task 4: Every other mentor page

Leads (list and detail), bookings (list and detail), sessions, students (list, student, applications, shortlist, career test, chats), chats, application detail, help. New shell, shared page header, cards, tables to stacked cards at 390, status pills in words. No layout redesign beyond that.

- [x] Fix only what the 390 px sweep finds; commit `Redesign: mentor pages fixes (…)`.

### Task 5: Verify

- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- [x] Sign in as a test mentor (you sign in in the preview pane) and open every mentor page at 390 and 1440 px.
- [x] Commit; no push.

## Mockup parts with no data (to be left out unless you decide otherwise)

| Screen | Mockup shows | Why |
|---|---|---|
| Dashboard | Session length ("45 min") | Session rows have name, start and student only |
| Dashboard | "Join" for a session | No meeting link in the dashboard data; the row links to the booking page, which has the existing actions |
| Dashboard | "Approve" on each document | No approve control on the dashboard; Open goes to the student's documents, where review happens today |
| Dashboard | "shared today" on documents | Not in the data |
| Dashboard | Enquiry details ("wants Master's in the UK, Sep 2027") and the quoted message; "Mark contacted" | Dashboard leads have name and hours left only; Reply opens the lead page, which has these |
| Availability | Mentor photo and "Change photo" | Mentor profiles have no photo |

## Decisions (approved 2026-12-04)

1. **Overlapping hours (QA #17):** the form shows "These hours overlap. Change one before saving." and blocks saving until fixed. Form-side check only; QA #17 stays open for the server check.
2. **QA #32:** the Leads source filter label becomes "IELTS sample" (copy only), in Task 4.
3. **Test data:** `scripts/seed-dev-portal.mts` gets `--mentor <email>` (aa_dev only): assigns the test student to that mentor and adds a booking for today, an enquiry and a shared document. The developer signs in as the mentor in the preview pane.

The left-out mockup parts above are approved. Next after this batch: the partner portal (`Partner-Programme.dc.html`) as its own plan, with an under-18 applicant in the seed data.

## Result (2026-12-04)

Done on `feat/frontend-redesign-mentor`: every mentor page checked at 390 and 1440 px, signed in as a test mentor with seeded data. Not checked in the browser: `/mentor/chats/[conversationId]` (no shared chat in the test data; it uses the same support views as before). Days left on both dashboards now follow the applications page (to 23:59 Pakistan time, "9 days left").
