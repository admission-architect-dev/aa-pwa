# Build backlog (owner directive, 2026-11-24)

The owner asked for every SRD module to be built first, without waiting for answers, reviews or manual testing, and tested together at the end. The phone install (PWA, SRD 5.6) comes last. Each line is one branch and one PR, merged when CI is green. Assumptions made instead of asking are recorded in `docs/RISK-REGISTER.md`.

Rules that still apply: the shared access check on every action and route, zod at every boundary, `op()` for trusted Mongo operators, money in integer minor units, no secrets in the browser, no new npm packages without approval. An outside account the owner hasn't chosen yet (payment gateway, video, speech scoring) gets an adapter with a working stand-in.

| # | Module | SRD | Status |
|---|---|---|---|
| 1 | Business settings and in-app notifications | 7, NOTIF | done (PR #21) |
| 2 | Profiles, academic profile, test scores, data export, account deletion | PROF, AUTH-10 | done (PR #22) |
| 3 | Payments, orders, coupons, refunds, invoices and entitlements (sandbox gateway) | PAY | done (PR #23) |
| 4 | Mentor availability and bookings | BOOK | done (PR #24) |
| 5 | Full mock test engine (Reading, Listening, Writing AI grading) | MOCK | done (PR #25) |
| 6 | Document vault (GridFS storage, scan status) | DOC | done (PR #26) |
| 7 | IELTS Speaking AI | SPEAK | done (PR #27) |
| 8 | Service requests and quotes | SVC | done (PR #28) |
| 9 | Admin console, users, reports, audit viewer | ADM, AUD | done (PR #29) |
| 10 | University finder and shortlists | UNI | done (PR #30) |
| 11 | Application tracker | APP | done (PR #31) |
| 12 | Virtual internships and certificates | VINT | done (PR #32) |
| 13 | Psychometric career test | PSY | done (PR #33) |
| 14 | Assistant: human handoff and chat history | KB-06, KB-07 | done (PR #34) |
| 15 | Cost and abuse controls (budgets, kill switches) | GUARD | done (PR #35) |
| 16 | Role dashboards and in-app help | DASH, HELP | done (PR #36) |
| 17 | Live interactive lab | LAB | done (PR #37) |
| 18 | Installable app and offline support | 5.6 | done (PR #38) |
