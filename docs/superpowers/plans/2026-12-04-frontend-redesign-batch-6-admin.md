# Frontend redesign, batch 6: admin area

**Branch:** `feat/frontend-redesign-admin` (from `feat/frontend-redesign-partner`). Not pushed: all redesign branches go up together after this batch.

**Mockups:** `docs/design/screens/Admin-Dashboard.dc.html`, `docs/design/screens/Admin-Users.dc.html`.

**Rules (unchanged):** look, layout and copy only. No changes to server actions, route handlers, `src/features/*/server`, `src/lib`, models, auth, payments or access checks. Every behaviour, permission and validation message stays. Mobile first: 390 px, 44 px touch targets, contrast at least 4.5:1, status in words and not colour alone. No invented figures or names. The admin two-step login (`/two-step`, the sign-in form, set-up and verify forms) is not touched.

## Task 1: Admin shell with the grouped sidebar

**Files:** `src/app/(admin)/layout.tsx`, `src/constants/navigation.ts`, `src/components/layout/portal-shell.tsx`, `src/components/navigation/portal-nav-icons.tsx`, `src/features/auth/components/portal-account.tsx`, tests.

- The admin area moves to the portal shell (deep navy sidebar, "Admin" under the logo), like mentors and partners.
- Sidebar groups as in the mockup, covering every link in today's admin menu:
  - Dashboard
  - **People:** Users, Leads, Support questions
  - **Services:** Bookings, Service requests, Internships, Client forms
  - **Content:** Universities, Fees to re-check, Question bank, Content, Knowledge base
  - **Money and system:** Payments, Reports, Spending, Audit log, Settings
  - Help in the smaller list at the bottom.
- Labels stay as they are today ("Content", "Universities", "Fees to re-check"), so nothing is renamed that people already know. The mockup's "Guides & articles" and "Universities & fees" are left out (see decision 1).
- Phone: tabs Dashboard, Users, Leads, Support, then More with every other link.
- Header: initials and name, no links (the notifications and profile pages are in the student area), as for mentors and partners.
- The Content Studio (content editors) keeps its current shell; not in this batch.

- [ ] Tests: every admin menu link appears exactly once across groups and Help; group headings render; tabs plus More cover every link.
- [ ] Commit `Redesign: admin shell with grouped sidebar`.

## Task 2: Admin dashboard (Admin-Dashboard)

**Files:** `src/app/(admin)/admin/dashboard/page.tsx`, `AdminHome` in `src/features/dashboards/components/dashboard-views.tsx`, test.

- Header: "Admin dashboard", with the current description kept ("What needs attention today."). A "Search users" box that opens the Users page with that search (the only search that exists; see decision 2).
- Tiles in the mockup style: all ten existing tiles with the same numbers and links. A tile that needs action says so in words ("Needs action"), not only in red.
- **Needs attention:** one row for each tile that needs action today (from the same data), with an action link ("Open"). When none: "Nothing needs attention right now."
- **Recent activity:** the five newest audit log entries (time in PKT, who, action as written in the audit log), with an "Audit log" link. Uses the existing `listAudit`; admins already have audit access (see decision 3).
- The Super Admin card (spending percentages and links) is kept with the same text, restyled as a card. Spending at 80% or more is marked in words as well as colour.
- Left out (no data for it): "reply due in 2 h", refund request rows and the mockup's smaller tile set.

- [ ] Tests: tiles show numbers and labels; a warning tile says "Needs action"; the attention list shows only those tiles; the empty line when there are none.
- [ ] Commit `Redesign: admin dashboard`.

## Task 3: Users (Admin-Users)

**Files:** `src/app/(admin)/admin/users/page.tsx`, a small view component and test.

- Header: "Users", with the description "Students, parents, mentors, partners and staff."
- Filters with visible labels: Search users (name or email), Role, Status, then a Search button. They wrap on a phone.
- From 640 px, a table: Person (initials, name, email), Role, Status (pill in words), Joined (date), Open. On phones, the same as cards.
- Roles and statuses in words. Roles: "Content editor", "Super admin". Statuses: "Active", "Email not verified", "Profile not finished", "Waiting for parent", "Suspended", "Deactivated" (see decision 4).
- "Showing N people", plus "the newest 100; search to narrow it" when the list hits the server's limit of 100.
- Left out (the list doesn't have this data, and adding it would be a server change): the Two-step and Under 18 columns, and Previous/Next pages.
- The user detail page (`/admin/users/[userId]`) gets the shared parts in Task 4. Its role, suspend and two-step reset controls are unchanged.

- [ ] Tests: role and status words; the limit line at 100; the empty state ("No accounts match.").
- [ ] Commit `Redesign: admin users`.

## Task 4: Every other admin page: shared parts and 390 px fixes

**Files:** the pages under `src/app/(admin)/admin/` and the views they use (markup only).

Pages: applications (detail, student), audit, bookings (list, detail), career test, client forms (list, detail), content, cost rates, fees to re-check (courses), documents, help, internships (home, programmes, programme page, learning space, reviews), knowledge base, live session, leads (list, detail), notifications, payments (list, order, catalogue), question bank, reports, service requests (list, detail), settings, shortlists, spending, support (list, detail), universities (list, detail, stale fees), user detail.

- Shared parts on every page: `PageHeader`, buttons from the UI kit, statuses as `StatusPill` with the word, `EmptyState`, `FormAlert`, and back links at 44 px.
- 390 px: filters wrap, wide tables scroll inside their own box with the first column readable, no sideways page scroll, every control at least 44 px.
- Internships: the programme page and review queue already have the partner redesign. Check them in the admin context (Cancel programme, Publish, Mark completed). The admin internships home (partners, reports, messages with minors, certificates) gets the same cards.
- Work in small commits by area (for example `Redesign: admin people pages`, `Redesign: admin services pages`, `Redesign: admin content pages`, `Redesign: admin money and system pages`).

## Task 5: Checks

- `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- Browser, signed in as the test admin, at 390 and 1440 px: every admin page above. Pages that need an id use existing aa_dev records (the test student, the seeded booking, order, programme and submission).
- The two-step login is checked only by using it (sign-in, then the authenticator step); its code is not changed.
- No seed change is planned. If a page has no aa_dev data to show, I'll say so in the report instead of adding data.

## Decisions for you (my default in brackets)

1. **Sidebar labels:** keep today's admin labels inside the mockup's groups, rather than the mockup's "Guides & articles" and "Universities & fees". [Keep today's labels]
2. **Dashboard search:** there is no search across people, orders and applications. The box searches users only and says "Search users". [Users only]
3. **Recent activity:** show the five newest audit log entries with the action as the audit log writes it (for example `payment.paid`), rather than invented sentences. [Yes, as the audit log writes it]
4. **Status words on Users:** "pending_verification" becomes "Email not verified", "pending_profile" "Profile not finished", and "pending_guardian_consent" "Waiting for parent" (mockup). [Yes]

## Test account

- `itii.shah01@gmail.com` is now **admin** in aa_dev (`pnpm make-admin itii.shah01@gmail.com --role admin`, done 2026-12-04; it was a student). It was signed out of 2 devices.
- The next sign-in asks for the two-step set-up with an authenticator app, because admins need it. Have one ready (Google Authenticator, Microsoft Authenticator or similar).
- While it's an admin, this account can't open the student pages. To switch it back after the batch: `pnpm make-admin itii.shah01@gmail.com --role student`.
