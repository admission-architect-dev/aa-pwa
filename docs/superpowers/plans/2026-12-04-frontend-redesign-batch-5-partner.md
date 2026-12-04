# Frontend redesign batch 5: partner portal — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the partner area the approved look: the navy portal shell with the partner menu, and the programme page as in `Partner-Programme.dc.html` (header with status and seats, section chips, applicant cards with the "Under 18" label and safeguarding note, work waiting for review), plus the other partner pages on the shared parts.

**Architecture:** Reuse batch 4's `PortalShell` with a partner branch in `portalNavFor` (from `PARTNER_NAV`). Restyle inside the existing internship views (`ManagedProgramme`, `ManagedProgrammes`, `ReviewQueue`, `PartnerHome`) using only the data they already get. The server already hides an under-18 applicant's email and phone (`listApplicants`: VINT-04, VINT-11, QA #28); this batch only changes how that is shown.

**Tech Stack:** as batch 4. No new packages.

**Spec:** `docs/design/screens/Partner-Programme.dc.html`, `docs/design/README.md`, `docs/QA_TEST_PLAN.md`.

**Branch:** `feat/frontend-redesign-partner`, from `feat/frontend-redesign-mentor`.

## Global Constraints

- Look, layout and copy only. No edits to server actions, route handlers, `src/features/*/server`, `src/lib`, models, auth or access checks.
- Safeguarding stays as it is: an under-18 applicant (or one whose age isn't on file) never shows a personal email or phone, and the safeguarding note keeps its full wording. The server decides this; the page only shows what it gets.
- Every behaviour, permission and validation message stays (applicant actions, review form, attendance, announcements, messages).
- The live lab pages (`/partner/programmes/[id]/lab`, `/partner/lab/sessions/[id]`) are plan only (SRD 4.19): they get the new shell but no other changes.
- `ManagedProgramme` and `ReviewQueue` are shared with Admin (`/admin/internships/...`): the restyle shows there too, inside Admin's current shell.
- No invented figures, names or dates; 390 px first, 44 px targets, status in words.

## Review Focus

1. **Under-18 applicants:** "Under 18" label in words, safeguarding note shown, no email or phone anywhere on the card, before and after an offer. Tested with a rendered applicant and checked in the browser with seeded data.
2. **Adult applicants:** contact details only from the offer stage ("Contact details appear once you make an offer." before).
3. **Admin's programme page** still works with the restyled views.
4. **Partner menu:** only `PARTNER_NAV` pages.

---

### Task 1: Partner area on the portal shell

**Files:** `src/constants/navigation.ts` (`portalNavFor("partner")`: primary = Dashboard, Programmes, Submissions; more = Help; tabs = Dashboard, Programmes, Submissions + More. Applicants redirects to Programmes today, so it stays out of the menu), `portal-nav-icons.tsx`, `src/app/(partner)/layout.tsx` (`shell="portal"`, `sidebarLabel="Partner"`), `portal-account.tsx` (partners: initials and name, no student-area links, as for mentors), tests.

- [x] Tests: partner menu has only partner pages; mentor, student and parent menus unchanged.
- [x] Commit `Redesign: partner area uses the portal shell`.

### Task 2: Programme page (Partner-Programme)

**Files:** `src/features/internships/components/internship-views.tsx` (`ManagedProgramme` only), `src/app/(partner)/partner/programmes/[programmeId]/page.tsx`, test.

- Header: "Programmes / title" breadcrumb, title, line with field, weeks, start date and "N of M seats", status as a pill in words, "Edit programme" (jumps to the existing edit form).
- Section chips: Applicants (n), Interns (n), Attendance, Announcements, as links to the sections on the page.
- Applicant cards: initials, name, "Under 18" pill, status pill, "Applied <date>", then either the safeguarding banner (under 18), the contact details (adult from offer) or "Contact details appear once you make an offer."; answers with their questions; existing actions (Shortlist, Interview, Offer, Reject, Withdraw offer) as buttons.
- Interns, attendance, announcements, messages: same content in cards.

- [x] Tests: under-18 card shows the label and note and no email or phone even if the view had one; adult before offer shows the "appear once you make an offer" line; statuses in words.
- [x] Commit `Redesign: partner programme page`.

### Task 3: Work waiting for review, dashboard and programmes list

**Files:** `ReviewQueue`, `PartnerHome`, `ManagedProgrammes` in `internship-views.tsx`; their pages.

- Review card as in the mockup: week and task, intern, on time or late, revisions used, "Open the submitted file", then Decision, Score /100, Feedback, "Save review" (the existing form and fields).
- Dashboard and programmes list on the shared cards, empty states kept.

- [x] Commit `Redesign: partner review queue, dashboard and programmes`.

### Task 4: Test data and checks

**Files:** `scripts/seed-dev-portal.mts` (aa_dev only).

- `--partner <email>`: adds that partner account to the test partner org ("Brightpath Labs (test)"), puts a second test programme in "published" with two made-up applicants, and adds one submission waiting for review from the existing test intern.
  - **Under-18 applicant:** a made-up student account aged 16 ("Test Applicant Minor (test)"), status "offered", so the check covers the case where an adult's contact details would show.
  - **Adult applicant:** a made-up student aged 20, status "submitted".
  - Made-up accounts have no password (nobody can sign in to them) and are marked so a re-run replaces them.
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- [x] You sign in as the test partner in the preview pane; I check every partner page at 390 and 1440 px, and that the under-18 card shows no email or phone.
- [x] Commit; no push.

## Mockup parts with no data (left out unless you decide otherwise)

| Mockup shows | Why |
|---|---|
| Applicant photo | No photos; initials instead |
| "Interns (12)" style counts on every chip | Counts shown where the page has them (Applicants, Interns); Attendance and Announcements have none |
| "Submissions (2)" chip on the programme | The review queue is a separate page across programmes; the chip links there |

## Decisions (approved 2026-12-04)

1. Test partner: `itii.shah01+partner@gmail.com`, made a partner with `pnpm make-admin`, seeded with `--partner`.
2. Under-18 applicant: made-up applicant accounts from the seed (no password, marked, aa_dev only).
3. Admin pages: the restyled views also show on Admin's internship pages; accepted.

Notes from the review:
- The partner agreement and safeguarding code steps stay exactly as they are, shown in the new style, never bypassed in the UI. The seed marks the test organisation's agreement accepted (it is normally accepted when an organisation registers) and leaves the safeguarding code for the partner to accept in the app.
- A test checks the under-18 card shows "Under 18" and no email or phone.

## Result (2026-12-04)

Done on `feat/frontend-redesign-partner`: `dfbea03` shell, `d9edd5b` programme page, `504d77c` review queue, dashboard and programmes, `98de79a` fixes from the 375/1440 px check.

- Checked in the browser as the test partner at 375 and 1440 px: dashboard, programmes, programme page, submissions, applicants (redirects to programmes). No sideways scroll; every control at least 44 px.
- Under-18 card on the real page: "Under 18" pill and safeguarding note, no email or phone (seeded phone +447700900123 not on the page). Also covered by `applicant-card.test.tsx`.
- Seed: the test organisation's partner agreement is marked accepted; the safeguarding code is left for the partner to accept in the app. Made-up applicants have no password.
- Not browser-checked: the admin views that share these components (`/admin/internships/programmes/[id]`, `/admin/internships/reviews`); same markup, different header link target.
