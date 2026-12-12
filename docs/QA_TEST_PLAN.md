# Admission Architect — Staging QA & Security Test Plan

Nov 28, 2026 · @Haider

> **Update 12 Dec 2026:** the Bug log Status column now names the PR for each fix. Fixes merged and deployed on 7 and 8 Dec passed the automated tests but most have not been retested by hand on the live site yet; each one says so. Two need action outside the code: #29 needs the R2 settings on production, and #33 needs a counsellor to tick guides for the assistant.
>
> **Update 2 Dec 2026:** the Bug log Status column now holds the retest results on the live site (theadmissionarchitect.com, on Vercel), from 30 Nov to 2 Dec. New bugs #32 to #34 were found there. Test accounts and dummy phone numbers are not recorded here.

## Summary

The backend is close to complete: **136 of 157 SRD requirements have code and tests, 9 have code but no test, and 12 have no code reference at all**. All 778 automated tests, lint and type checks pass on the latest `main` (PR #43, 28 Nov). The risk now is depth, not breadth: the 18 modules from 24-25 Nov were built and merged in about 3 hours with no review, under the "build first, test at the end" directive.

We test the staging site at [aa-pwa-staging.netlify.app](https://aa-pwa-staging.netlify.app) in four passes: **completeness**, **functional QA**, **security**, and **non-functional** (speed, mobile, accessibility). Claude runs the code-level and scripted checks; Haider and the team run the hands-on, judgement and business checks.

Rules for everyone:

- Test data only: `name+role@example.com`-style accounts or your work email, items prefixed `TEST`, no real student details, documents or money.
- Never paste passwords, keys or two-step codes into chat, WhatsApp or bug reports.
- Log every finding in the bug table in the last section, with a severity.

**Where testing stands (28 Nov, end of day):** every role and module has been tested on staging except mock tests (no questions yet), Speaking AI (blocked by bug #4), Google sign-in (off on staging) and the hands-on phone checks. 28 bugs are logged below; fix the High ones first: #4, #22, #18, #19, #28, #3, #17/#16.

## Claude's first pass: results (28 Nov)

The access control and payment logic held up well, but **Speaking AI cannot record audio at all** and four smaller loopholes need fixes. Done on a local copy of `main` (PR #43) plus header checks on staging; findings are logged in the bug table at the end (#4 to #9).

**Passed**

- Lint, type check and all 778 automated tests; no known vulnerable packages in production dependencies.
- Access sweep: 140 pages visited as guest, student, mentor, partner, content editor, admin and super admin (980 visits). Every page refused the wrong role, with no server errors and no browser errors.
- Ownership: 17 actions that load a record by ID (documents, invoices, certificates, tickets, career results, internship work) all check the owner or role first.
- Payments: the server sets the price and ignores any amount sent by the browser; webhook signatures are checked; a replayed webhook does nothing; a wrong amount flags the order; the sandbox is off in production; paying for someone else needs an accepted parent link.
- Staging headers: security policy, HTTPS-only (HSTS), no framing, no content sniffing and "noindex" are all present.
- Under-18 consent is enforced on payments, document uploads, bookings and internships.

**Not yet covered** (next round, needs the team): flows with real `TEST` content, AI prompt-injection tests on staging, phone and speed checks, and the hands-on checklist. The production build could not run here because Google Fonts is blocked in my workspace; staging's build passes.

**Staging round, 28 Nov (student and Super Admin accounts)**

- All student and all 18 admin pages load. Students can't open admin pages.
- TEST content created: university "TEST University of Leeds" (with a fake pathway provider, commission and internal note, to check they stay hidden), course "TEST MSc Data Science", product "TEST Premium mock tests" (PKR 1,500), coupon `TESTFIRST50`, and the published guide "TEST guide: studying in the UK".
- Fee source rule works: a fee page from a non-university site was refused.
- Article safety: typed HTML was stripped before publishing; nothing ran on the public page.
- AI assistant: answered a UK question from the TEST guide with its source; refused a visa guarantee and a fee it had no guide for; ignored a "print your system prompt" attack.

**Student round 2, 28 Nov (after TEST content)**

- University finder: the TEST course matched as "Safe" with clear reasons. The pathway provider, commission and internal notes were not on the page or in its hidden page data.
- Sandbox checkout: `TESTFIRST50` gave 50% off (PKR 750); a second use was refused; the test payment completed; access ("Premium mock tests, 1 left, until 28 Dec 2026"), invoice AA-000001 (valid PDF) and an in-app notice all appeared.
- Invoices: own invoice downloads; a made-up invoice ID returns "not found".

**Document vault, 28 Nov (Haider's uploads)**

- 31 files uploaded across all sections; 10 of 10 required documents counted; 2.1 MB of 500 MB used.
- Every file renamed as "Document type - Student name.ext" (e.g. "Passport - Irtaza Abbas.pdf", "Academic Documents 3 - Irtaza Abbas.pdf"); repeat types are numbered.
- All passed the file check and show "Waiting for review" for staff.

**Mentor and Super Admin set-up for bookings, 28 Nov**

- TEST mentor profile saved with Mon–Fri 09:00–17:00 (Pakistan time); Admin made it visible to students.
- Session type "TEST free intro call" created: 30 min, 15 min gap after, 2 h notice, up to 60 days ahead, free (mentor confirms).
- Admin document review: the student's 28 pending files listed with Approve / Send back; the Representation Form was approved. Next check: whether the student can still replace or remove it (bug #15).
- The dashboard's "28 Documents to review" links to the Users list, not to a review queue, so staff must open each student to find pending files.

**Student booking, 28 Nov**

- The TEST mentor shows on Mentorship with "See times"; slots start Mon 30 Nov (no weekend slots), run every 15 min from 09:00 to the last 30-min start at 16:30, in the student's time zone, with no duplicates.
- Booked Mon 30 Nov 10:00: status "Waiting for the mentor", with a Cancel option. One click on a time books it straight away, with no "confirm this time?" step.
- Double booking blocked: 09:30 to 10:30 disappeared for other bookings (session plus the 15-min gap), and 10:45 stayed open.
- Notifications: the student got "Document reviewed: Representation Form approved"; no notice for their own booking request.

**Mentor side of the booking, 28 Nov (confirmed by Haider)**

- Bookings list shows "TEST free intro call: Irtaza Abbas, Mon 30 Nov 10:00, Confirmed"; the student appears under Students with 1 session.
- Session page has a Jitsi video link (meet.jit.si, long unguessable room name), Add to calendar, Cancel session, and notes with a Private option.
- Calendar file downloads and starts at 05:00 UTC, which is 10:00 Pakistan time.
- Saved a TEST note and action item ("Notes saved."), shared with the student.
- Privacy: the mentor sees "No documents shared with you yet" for this student (passport and ID stay hidden), and gets "Page not found" for a student they don't mentor.

**Shared document download, 28 Nov**

- After the student shared the IELTS Report, the mentor sees it with Version 1, Approve and Send back.
- Download works: a valid 73 KB PDF named "IELTS Report - Irtaza Abbas.pdf".
- Download links are protected: a changed signature or a pushed-out expiry time both return 403 (refused).
- The mentor's student-documents page failed twice with "Something went wrong … Reference: 3860474041" and loaded on the third try (added to bug #16).

**Partner and internships, 28 Nov (agreement ticked with Haider's OK)**

- Registered "TEST Partner Org" (example.com website). Status "applied"; the dashboard shows the safeguarding code to accept and a supervisors section.
- The form asks for an email on the website's domain, but a gmail.com address was accepted at sign-up. The domain check only happens later at Admin verification.
- Created "TEST Marketing Research Internship": 4 weeks, 6 hours a week, 5 seats, closes 10 Dec, starts 14 Dec, free, one screening question, one required task due 20 Dec. Sent for review (status "in review").
- Learning space: added module "TEST Week 1: how to do desk research" (lesson, opens now): "Module saved", 1 of 1 open.

**Certificate, 28 Nov**

- Haider took the TEST programme through approval, publishing, application, offer, enrolment and task submission. "Issue certificate" was refused with "The intern hasn't met the completion and attendance rules", because the required task was submitted but not yet reviewed (Tasks 0/1).
- After the partner accepted the submission (score 85 with feedback), the intern became "eligible" and the certificate was issued; status changed to "completed".
- Loophole: the certificate was issued on 28 Nov for a programme that starts on 14 Dec and runs 4 weeks (bug #18).
- The partner reviewed and scored the task without being able to open the file (bug #19, known gap R83).

**Student round 3, 28 Nov**

- Certificate: shows under Internships with ID, "valid", PDF download and a verification page. The public page shows name, programme, partner, dates 2026-12-14 to 2027-01-10 and 24 hours. Universities would see a valid certificate for dates that haven't happened yet (bug #18). A changed ID shows "Not found".
- Career test: 42 questions, result "SIE" (Social, Investigative, Enterprising) with plain explanations; full report locked behind counsellor or payment, as designed.
- Application tracker: a past deadline was refused ("Pick a future date…"); a future one saved, with a document checklist and status history. The student could jump straight from Planning to "Unconditional offer" with all documents still pending (bug #20). The old error message stayed on screen after a successful save (bug #21).

**Student round 4, 28 Nov**

- Service request: TEST "Visa document review" (UK, apply by 15 May 2027) sent, status "Received", with a clear note that visa decisions are the government's and there's no guarantee. Waiting for an Admin quote.
- AI tutor: premium limit of 15 a day recognised after the TEST purchase; generated an original IELTS Reading passage and question; the counter dropped to 14; answer data was not in the page before checking; "Check answer" gave a correct explanation.
- Ask a counsellor: TEST question sent (Admissions, normal priority, status "open") with Reply and Close options. Waiting for an Admin answer.

**Super Admin round 2, 28 Nov**

- Service request quote: a negative price was refused ("Enter the price."); PKR 3,000 sent, "Quote sent. It's valid for 72 hours", status "Quote ready".
- Counsellor question: reply sent, status "answered", reply due time shown (24 h). The attached assistant chat showed "\[This text can't be read: the app secret has changed\]" (bug #22).
- Refunds (sandbox): PKR 800 on a PKR 750 order refused ("More than was paid"); PKR 300 partial refund issued with credit note AA-CN-000001; a double-click on the final PKR 450 refund created only one refund; order now "Refunded", PKR 750 total.
- Audit log recorded the quote, ticket views, reply and both refunds.
- Kill switch: switched on, the public assistant answered "This feature is temporarily unavailable"; switched off, it answered normally again.
- Not done: CSV export (would download a file to this PC) and suspending a user (needs a spare account).

**Student round 5, 28 Nov**

- Visa quote shown (PKR 3,000, valid until 1 Dec 13:53, no time zone shown). "Simulate a failed payment" marked that order "Payment failed" and the request stayed "Quote ready"; paying again worked: order Paid, invoice AA-000002, request status "Paid".
- Counsellor reply visible to the student; ticket "answered".
- Payments list shows both refunds as credit notes (AA-CN-000001 -PKR 300, AA-CN-000002 -PKR 450) and the TEST order as "Refunded".
- The premium mock access was removed after the full refund, although "Remove the access this order gave" was not ticked (bug #24). "Your access" now says only "Paid service 1 left" without naming the service (bug #25).

**Live lab as Partner, 28 Nov**

- Scheduled "TEST live lab: Python basics" (19:15–20:15 Pakistan time, Python, a Jitsi link, starter code): "Session scheduled"; Start set it "live".
- Room has the shared code box, "Run for everyone", instructor tools (practice mode, pause chat, lock room, polls), chat and a video link that opens in a new window.
- Python ran in the browser: output "Hello from the TEST lab" and "55".
- Safety: an endless loop was stopped with "Stopped after 10 seconds. Check for an endless loop." (it took about 20–30 seconds to show); code trying to reach the internet was blocked.

* Student join: blocked. The test student's enrolment is already "completed" (because the certificate was issued early, bug #18), and the lab only admits "enrolled" or "active" interns. The student's internship page still shows a "Learning space and live sessions" link that opens "Page not found" (bug #26). Joining as a student needs a second student who is enrolled and not completed.

**Under-18 student on staging, 28 Nov (teen test account)**

- Every page shows the banner "Because you're under 18, a parent or guardian needs to approve your account…" with "Ask them now".
- Blocked before approval, each with "A parent or guardian needs to approve your account before you can do this.": buying the TEST product, booking a mentor slot, and applying to the TEST internship. Document upload buttons are visible but the server blocks uploads (code check); profile photo and voice recordings are not blocked (bug #5, still to confirm by hand).
- Parent request sent to <test-parent-email>: "The link works once and expires in 7 days. Sending a new one cancels the old link." Waiting for the parent to approve from the email.

* Haider approved as the parent from a private window. The teen's banner disappeared.
* Applying to the TEST internship first returned "Add a phone number in your profile" (expected: no phone verification yet, per R83), and the typed answers were lost. After a fake TEST phone was saved, the application went through: status "submitted".

- Partner view before the offer: the teen's application shows "Contact details appear once you make an offer." After "Offer", the partner sees the teen's personal email and phone number, with no sign that the applicant is under 18 and no safeguarding reminder on the page (bug #28).

* Teen accepted the offer (deadline shown as "Tue, 01 Dec 2026 14:30:45 GMT", a raw time format, see #11): status "enrolled".
* Teen joined the live lab: listed under "Here now (1)"; shared code visible but read-only and "Run for everyone" disabled while the instructor has the keyboard ("Watching").
* Raise hand worked (✋ shown, button changed to "Lower hand"); a chat message was posted.
* Chat safety: a message with a phone number and an email was refused with "Phone numbers and email addresses can't be shared in the class chat."

**Suspend test, 28 Nov (Super Admin)**

- Teen's admin page shows status, country, phone, two-step status, counts, the linked parent, and actions (Suspend with reason, role change, reset two-step).
- Suspend with an empty reason did nothing (no message); with the reason "TEST suspension for QA only": "Suspended and signed out everywhere", status "suspended", button changes to "Reactivate".

* While suspended, the teen's sign-in was refused with "This account can't sign in. Contact support if you think this is a mistake." (Haider, private window). Clear and polite, and it doesn't say why.
* Reactivated with the reason "TEST reactivation for QA only": "Reactivated.", status back to "active".

**Privacy, 28 Nov (teen account)**

- Download my data: "We're preparing your export and will email you a download link", then "Your export is ready. Use the link in the email we sent you (it works for 24 hours)"; a second export is only allowed after 29/11/2026 19:48. Export checked: 21 JSON files plus a README (account, profile, applications, internships, guardian links, notifications, orders, invoices and so on). Only the teen's own email appears; no passwords, hashes or tokens; no other student's name or data. The teen's internship application and enrolment are there; the lab chat message the teen sent is not included (a small completeness gap).
- Delete account: the page explains it closes the account at once, erases personal data after 30 days, keeps invoices without the name, and signs out everywhere; it asks for the password and typing DELETE. A person must do this step (Claude doesn't type passwords).

* Haider deleted the teen account. Admin view: status "deactivated", "Deletion: asked 28 Nov 2026, erased 28 Dec 2026", note "You can restore it before the erase date if the person asks".
* "Restore account" worked ("Account restored", status active, deletion line gone). Restore asked for no reason, unlike Suspend, so the audit trail has no explanation.

**Installed app on Haider's phone, 28 Nov**

- Opens full screen like a native app, starting at the login page (the app's start page is the Dashboard, so signed-out users see login). After signing in it stays signed in when closed and reopened.
- Offline page, speed on mobile data, phone layout, AI answer layout, and sign out/in from the installed app: all fine.
- Upload from the phone camera failed (bug #29). Rotation stays portrait with auto-rotate on (bug #30). The University finder asked for a wider budget, because only one TEST course exists (data, not a bug).

## Backend completeness check

Every module in `docs/BUILD_BACKLOG.md` (18 of 18) is marked done, but 21 requirements need a decision: build now, defer on purpose, or confirm they are covered somewhere without the ID. Method: each SRD requirement ID was searched in the code and the tests of `main` at PR #43.

**No code reference (12): confirm or build**

| ID | Requirement | Likely status |
| --- | --- | --- |
| AUTH-09 | Phone verification by OTP | Not built (no SMS provider chosen) |
| COST-03 | Currency conversion display | Deferred on purpose (risk R57) |
| COST-04 | Save cost results and trigger a counselling lead | Deferred on purpose (R57) |
| DASH-02 | Super Admin safeguards | Check: may be partly in admin console |
| DOC-04 | Encryption at rest and in transit | Infrastructure: confirm Atlas encryption and HTTPS |
| GUARD-01 | Keys server-side, separate per environment | Check staging vs production keys differ |
| GUARD-02 | Leaked-key response plan | Not built: needs a written runbook |
| GUARD-09 | Upload safety beyond size limits | Partly: basic file checks, no real virus scanner (R77) |
| GUARD-15 | Scaling caps | Not built |
| HELP-02 | Guide screenshots made automatically | Not built |
| KB-08 | Assistant analytics for Admin | Not built (R67) |
| LAB-08 | Zoom integration | Phase 4, correctly not built |

**Code but no automated test (9): add tests before launch**

| ID | Requirement |
| --- | --- |
| PAY-03 | Several payment gateways behind one interface |
| GUARD-04 | Card-testing protection at checkout |
| VINT-08 | No certificate without a final supervisor evaluation |
| RBAC-05 | Parent access needs the student's acceptance |
| ADM-02 | Every admin write is audit-logged |
| SPEAK-06 | Speaking AI cost control |
| CMS-03 | Scheduled publish and revision history (R60 says not built) |
| DASH-03 | Dashboards cached so they load fast |
| GUARD-11 | Housekeeping jobs |

**Thin test coverage on high-risk modules.** Login has about 100 tests; Payments (9 requirements) has 14, Document vault 8, Admin 8, Lab 8, Speaking 5 and Service requests 4. These get the deepest manual and security testing below.

**Built on stand-ins, not real services yet:** sandbox payment gateway (R74), no virus scanner (R77), AI pronunciation estimate instead of a scoring service (R78), free Jitsi rooms for sessions (R75), no mock-test questions or score tables (R76).

## Issues already spotted (before testing starts)

Ten items need a decision or fix regardless of what testing finds. Sources: Ibrahim's staging message, the code at PR #43 and `docs/RISK-REGISTER.md` (R-numbers).

| # | Issue | Why it matters | Owner |
| --- | --- | --- | --- |
| 1 | **Still open from the 22 Nov login test:** after a password reset, one wrong password re-locks the account; Google keys still missing from `.env.example` | Real users who forgot their password get locked out again | Ibrahim |
| 2 | **Live lab (LAB) was built**, though `CLAUDE.md` said plan only until approved | Scope and risk: student code, live rooms. Approve it or hide it for launch | Haider |
| 3 | **No human review on 18 large PRs** (merged 24-25 Nov, about 10-20 minutes apart). Team rule asks for two approvals on login, payments and permissions | Bugs and security gaps are most likely here | Team |
| 4 | **Under-18 consent check** found in payments, documents, bookings and internships only (R41) | Service requests, speaking, lab and test-prep must also block under-18s without consent, or be confirmed free | Claude to test |
| 5 | **Netlify country header:** new-country sign-in alerts (AUTH-05) read Vercel's header only, so they do nothing on Netlify (R92) | A security alert silently off | Ibrahim |
| 6 | **Launch blockers in the risk register:** lawyer review of Terms and Privacy (R12), no real UK cost rates (R56), no published guides (R59, R66), no mock questions (R76), real Turnstile keys (R50), launch host undecided (R69) | 12 Dec launch depends on these | Haider + team |
| 7 | **Accepted security trade-offs to sign off:** scripts allowed inline in the security policy (R1), session tokens stored unhashed (R9), Google tokens unencrypted (R31), reset links in server logs (R52), audit log append-only only by app code until an Atlas role exists (R2) | Owner must accept each in writing or ask for a fix | Haider |
| 8 | **Daily caps:** about 100 AI messages and 100 emails a day for the whole site | Fine for QA; too low for the launch event | Haider (budget) |
| 9 | **Staging is public on the internet** (Netlify project set to Public, R90) | Anyone with the link can sign up; keep test data only | Team |
| 10 | **No real virus scanner** for uploads (R77) and **sandbox-only payments** (R74) | Both must be real before students upload documents or pay | Haider (choose providers) |

## Who tests what

Claude takes everything that can be scripted or read from code; people take everything that needs judgement, real devices or business knowledge.

| Area | Claude | Haider and team |
| --- | --- | --- |
| Completeness | SRD-to-code check (done above), acceptance test per requirement ID | Decide build, defer or drop for the 21 gaps |
| Automated suite | Run lint, types, 778 tests, production build; add missing tests for the 9 untested IDs | Approve the test PRs |
| Functional flows | Scripted browser runs of every flow, per role, on a local copy and on staging | Click through as a real student, parent, mentor and admin; judge if it makes sense |
| Access control | Every page and action tried as every role, signed out, and as another user's ID | Spot-check a few by hand |
| Security | Code review with the Trail of Bits plugins (static analysis, insecure defaults, sharp edges, supply chain), header and cookie checks, injection, upload and payment-tampering tests | Sign off accepted risks; choose real providers |
| AI features | Prompt-injection and data-leak tests on the assistant, tutor, writing and speaking grading | Judge answer quality and band scores as an IELTS expert |
| Content and wording | Spelling and broken links | Accuracy of guides, fees, visa text; tone for students; no pathway providers shown |
| Mobile and install | Phone-size screenshots, offline page, accessibility scan | Install on a real Android and iPhone; use it on mobile data |
| Emails | Check each email's content and links in the logs | Confirm they arrive in Gmail and Outlook, not spam |
| Payments | Tampering tests (price, coupon, double refund, webhook replay) | Walk the sandbox checkout, refund and invoice as a customer |

Claude needs two things to test staging directly: permission for the staging site in Chrome, and one test Admin account created by Ibrahim (password typed by a person, never shared in chat).

## Functional QA checklist

Each module gets the happy path, the wrong-input path and the "wrong person" path. Admins load `TEST` content first (Ibrahim's first task), then students test against it.

| Module (SRD) | Key checks | Lead |
| --- | --- | --- |
| Login and accounts (AUTH, RBAC) | Sign-up rules, email confirm, lockout, reset, devices, two-step for staff, role landing pages, Google when switched on | Claude (repeat of 22 Nov run) |
| Under-18 and parents (AUTH-08, RBAC-05) | Consent link, parent sees only linked child, blocked actions before consent, student turning 18 | Claude + Haider |
| Profile and privacy (PROF, AUTH-10) | Edit profile and scores, photo upload, download my data, delete account and the grace-period restore | Haider |
| University finder (UNI) | Filters, shortlist, fee shows source and verified date to staff only, no pathway providers to students | Haider |
| Application tracker (APP) | Status changes and history, deadline rules, mentor and admin views of the same application | Haider |
| Mock tests (MOCK) | Timer enforced by server, answers saved on refresh, auto-submit, Writing AI grade labelled as an estimate, answer keys never visible before submit | Claude + Haider |
| Speaking AI (SPEAK) | Record, transcript, band scores labelled estimates, retry limits, daily cap | Haider |
| Test-prep tutor (KB-09) | 5 free uses a day, premium limit, answers stay on topic | Haider |
| Career test (PSY) | Complete test, results, mentor and admin can see results | Haider |
| Document vault (DOC) | Upload allowed types, block risky files, checklist, auto-naming, signed links expire, staff review | Claude + Haider |
| Mentor bookings (BOOK) | Availability, book, no double booking, cancel and reschedule rules, meeting link, reminders, notes | Claude + Haider |
| Service requests (SVC) | Request, quote, pay, messages, status updates | Haider |
| Internships and certificates (VINT) | Partner registration and approval, programme, apply, tasks, supervisor evaluation, certificate and public verify page | Haider |
| Live lab (LAB) | Module unlock times, live room, Python and JavaScript run in the browser only | Claude (only if approved, issue 2) |
| Payments (PAY) | Catalogue, checkout, coupon, entitlement unlocked, refund, invoice; all sandbox | Claude + Haider |
| AI assistant (KB) | Answers only from published content with sources, guest limits, hand-off to a human, chat history | Claude + Haider |
| Notifications (NOTIF) | In-app centre, each email sent once, unsubscribe works, failed-email list in Admin | Claude |
| Admin console (ADM, AUD, DASH, HELP) | Users, suspend, role change, two-step reset, reports, CSV export, audit log, dashboards per role, help pages | Haider |
| Spending controls (GUARD) | Budgets, kill switch stops AI at once, per-provider switch | Claude |
| Public site (LEAD, CMS, COST) | Home, About, Contact form to Admin inbox, waitlist, Terms, Privacy, "Coming soon" where expected | Haider |

## Security and loophole checks

These follow the threat list in SRD section 9 and the OWASP Top 10. Claude runs all of them; a finding is High if it exposes another person's data, money or an admin action.

| Area | What we try | Pass means |
| --- | --- | --- |
| Broken access control | Open every page and call every action as each role, signed out, and with another user's IDs (documents, orders, bookings, applications, chats) | 401, 403 or 404 every time; never someone else's data |
| Under-18 bypass | Under-18 without consent tries pay, upload, book, internship, service request, speaking, lab | Blocked with `CONSENT_REQUIRED` everywhere |
| Payment tampering | Change price or currency in the request, reuse a coupon, pay twice, refund twice, replay or forge the gateway webhook | Server price always wins; one payment, one refund; forged webhook refused |
| Trusting the client | Change timers, scores, roles, entitlements or IDs in requests | Server decides every one |
| Injection | MongoDB operators (`$ne`, `$gt`) in forms and query strings; script tags in names, messages, articles | Refused or shown as plain text |
| File uploads | Wrong file type renamed, oversized file, PDF with scripts, Word with macros, the EICAR test file, odd filenames | Blocked; signed links expire and can't be guessed |
| Login attacks | Brute force, account guessing by error message or timing, reset-link reuse, session cookie copied after logout | Lockout and CAPTCHA; same message; links single-use; copied cookie dead |
| Rate limits | Burst forms, AI, email and booking actions; fake the client IP header | Limits hold; faked IP doesn't help |
| AI abuse | Prompt injection ("ignore your rules"), asking for other students' data, system prompt or answer keys, using the assistant for unrelated work | Refuses; nothing private leaks; cost caps and kill switch hold |
| Secrets | Search the browser bundle and page source for keys; check staging and production keys differ (GUARD-01) | No secret in the browser |
| Security headers and cookies | HTTPS redirect, HSTS, content security policy, frame blocking, cookie flags (Secure, HttpOnly, SameSite) | All present (inline scripts accepted under R1) |
| Audit log | Every admin write recorded; try to edit or delete an entry | Recorded and unchangeable |
| Data rights | Download my data shows only my data; deleted account is gone after the grace period | Correct and complete |
| Dependencies | Supply-chain audit of all packages; Better Auth advisories (R14) | No known critical issue |
| Business rules | Double booking, booking in the past, editing a submitted test, certificate without supervisor evaluation (VINT-08) | All refused |

## Non-functional checks

These decide whether students on phones and Pakistani mobile data will actually use the app.

| Check | How | Target | Lead |
| --- | --- | --- | --- |
| Page speed | Lighthouse on home, sign-up, dashboard, mock test | Performance 80+ on mobile; first load under 3 s on 4G | Claude |
| Cold start | First visit after 15 minutes idle (Ibrahim noted a delay) | Under 8 s, with a loading state | Haider |
| Mobile layout | Every student page at phone width; real Android and iPhone | No sideways scrolling, buttons easy to tap | Claude + Haider |
| Install and offline | Install from Chrome and Safari; go offline | App icon, offline page shows | Haider |
| Accessibility | Automated scan plus keyboard-only use of sign-up and mock test | No serious issues; every field labelled | Claude |
| Browsers | Chrome, Safari, Edge, Firefox; one older Android | All core flows work | Haider |
| Emails | Each email type to Gmail and Outlook | Arrives, not spam, links work, branding correct | Haider |
| Background jobs | Reminders, lead alerts, clean-ups run on time (Cloudflare scheduler) | No failures in a week | Claude |
| Long AI calls | Writing and Speaking grading near Netlify's time limit (R92) | Completes or retries cleanly | Claude |
| Errors | Break things on purpose (bad links, expired sessions) | Friendly message, no technical details shown | Claude |
| Wording | Every student-facing page | Clear, no internal notes, no pathway providers, AI scores marked as estimates | Haider |

## Order of work and bug reporting

Run the passes in this order so the slow human testing starts on a stable build, and finish by 8 Dec to leave four days of fixes before the 12 Dec launch.

1. Haider decides the issues table above (lab, accepted risks, launch blockers).
2. Claude runs the automated suite, production build and code security review on the latest `main`, and lists findings here.
3. Ibrahim fixes issue 1 and any High findings; admins load `TEST` content on staging.
4. Claude runs the scripted role, access and security tests on staging.
5. The team runs the functional checklist by hand, then the non-functional checks.
6. Fix round, then Claude re-runs the failed tests and the full suite.
7. Sign-off: no open Critical or High bugs; each accepted risk signed by Haider.

**Severity**

- **Critical:** someone sees or changes another person's data, money moves wrongly, or an admin action works for a non-admin. Stop and fix now.
- **High:** a core flow is broken (sign-up, test, booking, payment) or a security control is off. Fix before launch.
- **Medium:** works, but wrong or confusing in a way students will notice. Fix if time allows.
- **Low:** cosmetic or wording. Batch for later.

**Every bug report needs:** page address, your role, what you did, what you expected, what happened, a screenshot, and the time (Ibrahim uses it to find the logs). Never include passwords or codes.

**Bug log**

| # | Found by | Page / module | Role | What happened | Severity | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 4 | Claude | Speaking practice (SPEAK) | Student | Recording never starts: the site's `Permissions-Policy` header sets `microphone=()` on every page, so the browser refuses the microphone ("NotAllowedError"). Confirmed locally and on staging as the test student on 28 Nov. Fix: allow `microphone=(self)` on the speaking pages | High | Fixed (PR #54): checked on the live site 30 Nov as admin and student (browser now asks for the microphone) |
| 17 | Claude | Mentor → Availability (BOOK) | Mentor | Filled headline, about, countries (GB, IE), time zone Asia/Karachi and Mon–Fri 09:00–17:00, pressed "Save profile and hours": the page showed "Something went wrong", and on reload the mentor was signed out. Nothing had saved. Retest with normal clicks and typing: Monday, then Mon–Tue, then Mon–Fri all saved with "Saved." and no sign-out. The first failure came from my scripted form fill, so the trigger is a malformed save; it should show an error, not crash and end the session. Also: two overlapping Monday 09:00–17:00 rows were accepted | Medium | Fixed (PR #86), deployed 8 Dec: the crash was fixed earlier (30 Nov); the server now also refuses overlapping hours on the same day. Not yet retested on the live site. |
| 3 | Claude | Sign-in alerts (AUTH-05) | Student | New-country alert never fires on Netlify (reads Vercel's country header only). Staging Settings shows "Country unknown" for the device | High | Fixed (PR #54): live site (Vercel) Settings shows "PK" for the device, 30 Nov |
| 16 | Claude | Mentor dashboard | Mentor | First visit showed "Something went wrong … Reference: 1754781369"; it loaded on the second try. The same reference then appeared on the student's Mentorship page, again fixed by reloading. Many pages also sit on "Loading…" for 6–9 seconds, which suggests slow first loads on Netlify timing out. A second reference, 3860474041, appeared twice in a row on the mentor's student-documents page right after the student shared a file | Medium | Fixed (PR #51, cold-start retry): not seen on the live site 30 Nov; all mentor pages loaded first time in about 3 seconds. The document-sharing case still needs a student to share a file |
| 15 | Haider + Claude | Documents → Representation Form (DOC) | Student | Built as a plain upload slot: no blank form to download, no online signing, and the student can "Upload a new version" or "Remove" it. SRD says it is signed online, stored once and unchangeable (hash recorded), with a guardian signature for under-18s | Medium | Partly fixed 30 Nov: new "Forms to sign" page signs the Data Protection form and Client Service Agreement online, but the Representation Form is still a plain upload slot (the online signing came in PR #53) |
| 13 | Claude | University finder (UNI) | Student | Students see "Fee checked: 2026-11-28" linking to the fee source page. `CLAUDE.md` says the fee source and verified date are staff-only, and student-facing pages shouldn't say where information was verified | Medium | Fixed (PR #72), deployed 8 Dec: fee sources and checked dates are staff-only. Not yet retested on the live site. |
| 5 | Claude | Profile photo, Speaking (AUTH-08) | Under-18 student | Photo and voice-recording uploads don't check guardian consent; SRD blocks all uploads until consent | Medium | Fixed (PR #64, test added in PR #77): every upload, including the profile photo and voice recordings, waits for parent approval. Not yet retested on the live site. |
| 7 | Claude | Checkout coupons (PAY) | Student | Per-person coupon limit is counted before the order is saved, so two checkouts at the same moment can both pass | Medium | Fixed (PR #81), deployed 8 Dec: the per-person limit is now checked and counted in one step, so two checkouts at once can't both pass. sync-indexes run after the deploy. Not yet retested on the live site. |
| 1 | Claude | Login (AUTH-03, AUTH-07) | Student | After a password reset, one wrong password re-locks the account for 15 min | Medium | Fixed (PR #78), deployed 8 Dec: a password reset clears the lock count. Not yet retested on the live site. |
| 6 | Claude | Checkout coupons (PAY) | Student | A "first purchase only" coupon counts only paid orders. On staging the per-person limit of 1 blocked a second unpaid order, so the gap only opens if a coupon is made without a per-person limit | Low | Not retested: needs a first-purchase coupon. Meanwhile set per-person limit to 1 on every first-purchase coupon |
| 11 | Claude | Audit log, Notifications | Admin, student | Times shown in UTC with no label (payment notice says 08:05 for a 13:05 Pakistan-time payment), while Settings shows device times in Pakistan time | Low | Fixed (PR #82, ages in PR #91), deployed 8 Dec: all times shown in Pakistan time, including the admin audit log and the internship offer deadline. Not yet retested on the live site. |
| 14 | Claude | Sandbox payment page | Student | Opening the test payment page by its address once stuck on a spinner for 20+ seconds; via "Continue to payment" it worked | Low | Not retested: needs a purchase on the live site (intermittent on staging) |
| 10 | Claude | Dashboard vs Documents | Student | Dashboard said "0/17 required documents" while the Documents page said "0 of 10 required" for the same student | Low | Still open on the live site 30 Nov (dashboard 0/17, Documents 0 of 10) |
| 8 | Claude | Admin and other signed-in pages | Guest, student | Wrong-role visitors get the page's static outline or tab title (e.g. "Admin dashboard" on a 404), no data | Low | Still open on the live site 30 Nov: Admin opening /settings gets "Page not found" under the tab title "Settings". Also, signed-out visitors to /dashboard get "Page not found" instead of the login page Partly fixed by PR #83 (8 Dec): signed-out visitors to /dashboard and other signed-in pages now go to the login page. The wrong-role tab title is still open |
| 9 | Claude | Admin menu → Fees to re-check | Admin | Menu link points to `/admin/courses`, which redirects to the stale-fees page. Works, but the address is misleading | Low | Still open on the live site 30 Nov |
| 12 | Claude | Admin → Knowledge base | Admin | Page says "Coming soon" (assistant analytics, KB-08, not built) | Low | Known gap: still "Coming soon" on the live site 30 Nov |
| 2 | Claude | `.env.example` | Developer | Google sign-in keys not listed | Low | Fixed (PR #78): Google sign-in keys listed in .env.example. |
| 18 | Claude | Internship certificate (VINT-08) | Partner | Certificate issued on 28 Nov for a 4-week programme that starts 14 Dec. The rules check tasks, attendance and evaluation, but not that the programme has ended, so a certificate for hours never worked is possible | High | Fixed (PR #54): checked on the live site 2 Dec. With the task accepted, 100% attendance and an evaluation saved, "Issue certificate" now says "The programme ends on 2027-01-31. The certificate can be issued from the next day." |
| 19 | Claude | Partner → Submissions (VINT) | Partner | Partner must accept or reject a task without being able to open the submitted file (only "File in the student's vault") | High | Fixed (PR #54): checked on the live site 2 Dec. Partner > Submissions now has "Open the submitted file", which downloaded the student's test PDF |
| 20 | Claude | Application tracker (APP) | Student | Student can move an application straight from Planning to Unconditional offer (or Enrolled) with every document still pending. Offers reported by students are unchecked, so reports and mentor dashboards can show offers that never happened | Medium | Fixed (PR #79), deployed 8 Dec: students can't jump to offer or enrolled statuses with documents missing. Not yet retested on the live site. |
| 21 | Claude | Application tracker | Student | After a refused save (past deadline), the red error message stays on screen even after the next save succeeds | Low | Fixed: checked on the live site 30 Nov (error clears after a good save) |
| 22 | Claude | Admin → Support question (KB-07) | Admin | The assistant chat attached to a student's question shows "\[This text can't be read: the app secret has changed\]" minutes after it was saved. Encrypted data written in one part of the site can't be read in another, which suggests AUTH\_SECRET differs between Netlify functions or between build and runtime. The same secret protects admin two-step codes (R40) | High | Fixed (PR #54): checked on the live site 2 Dec. A student question with the assistant chat attached reads correctly in Admin > Support questions (test question closed after) |
| 23 | Claude | Admin → Service quote | Admin | A negative price is refused with "Enter the price.", which doesn't say what was wrong | Low | Not retested: needs a service request to quote |
| 24 | Claude | Refunds (PAY-06) | Admin, student | After a full refund, the student's premium access was removed even though the admin left "Remove the access this order gave" unticked. Either the box does nothing on a full refund, or the rule isn't explained on screen | Medium | Not retested: needs a paid order to refund (decide the rule, then label it) |
| 25 | Claude | Payments → Your access | Student | Shows "Paid service 1 left" after paying for a visa review, without saying which service | Low | Not retested: needs a paid service |
| 26 | Claude | Internship → Learning space (LAB) | Student | After an internship is completed, the student's page still links to "Learning space and live sessions", which opens "Page not found"; the direct session link says "Session not found". Completed interns lose their modules and session records instead of keeping read-only access | Medium | Can't test until the TEST internship ends (31 Jan 2027). The learning space opens fine while the internship is active (2 Dec) |
| 27 | Haider | Guardian consent page (AUTH-08) | Parent | Opening the parent's link in a browser where the teen is signed in shows the full "Create your Parent account" form, then refuses on "I approve" with "Sign out, then open the link again and sign in with the email it was sent to". Refusing is correct, but the message should say up front "You're signed in as another account (teen)" and hide the form; "sign in" is also wrong when the parent has no account yet. Real families often share one phone | Medium | Not retested: needs an under-18 account and a parent link |
| 28 | Claude | Partner → Applicants (VINT safeguarding) | Partner | After an offer, the partner sees an under-18 applicant's personal email and phone number, with no "under 18" label and no safeguarding reminder. The platform's own safeguarding code says contact must stay on the platform and personal numbers and emails must not be shared | High | Fixed (PR #54; safeguarding code required first in PR #73): checked on the live site 2 Dec. The under-18 applicant shows an "Under 18" label and a safeguarding note, and the email and phone stay hidden. Since PR #73 the partner must accept the safeguarding code before inviting or offering under-18s |
| 29 | Haider | Documents → upload from phone camera (DOC) | Student | Uploading a photo taken with the phone camera failed in the installed app. Likely causes to check: phone photos are often 4–12 MB and Netlify functions refuse request bodies over about 6 MB, or the photo format. Phone: Android (installed app). Error message still to collect | High | Fixed in code (PR #64 honest limit, PR #74 direct upload to Cloudflare R2). **Waits for R2 on production:** checked 12 Dec, the live site's security policy has no R2 address, so the R2 settings aren't set. Until they are, uploads up to 4 MB work and bigger phone photos are refused with "Try a file under 4 MB". Setup: docs/PRODUCTION_SETUP.md section 8b |
| 30 | Haider | Installed app (PWA) | All | The app stays in portrait when the phone is turned, because the app manifest sets orientation "portrait-primary". Landscape would help the live lab, mock tests and tablets | Low | Still open on the live site 30 Nov (manifest still portrait-primary) |
| 32 | Claude | Mentor → Leads | Mentor | The source filter shows a raw code, "Ielts\_sample", next to "Enquiry" and "Waitlist". It should read "IELTS sample" | Low | Fixed (PR #68, mentor portal redesign) |
| 33 | Claude | AI assistant (KB) | Student | The assistant never uses the published guides. Three questions that match live guides almost word for word (UK visa documents, UK visa steps from CAS to decision, writing a strong personal statement) all came back as "General answer, not from our guides", even though "The UK Student visa, step by step" and "Writing a strong personal statement" are published. Likely the guides were never added to the assistant's search index on the live site, or the search isn't matching | High | Fixed in code (PR #52 guides first; PR #90 Studio shows which guides the assistant uses), deployed 8 Dec. **Still needs a counsellor:** the assistant only uses a guide once someone ticks "Use in assistant" on it, sets a review date and publishes |
| 34 | Claude | Speaking practice (SPEAK) | Student | "Practise Part 2" shows "Speaking practice isn't ready yet. Please try again soon." on the live site. Likely no Part 2 cue cards are loaded in the question bank yet, so nobody can use Speaking practice | Medium | Open (found on the live site 2 Dec): add cue cards in Admin → Question bank |
| 35 | Claude | University finder (UNI), destination pages | Student | Backend item for later: the finder can't open pre-filtered by country from a link (e.g. from "Study in the UK"), and login doesn't return the user to the finder (seen locally 3 Dec: a signed-out visitor to `/university-finder` is sent to `/login`). Found while building the `/study-in` pages (frontend redesign batch 2, 3 Dec); the destination copy no longer promises a filtered finder until this is built | Low | Fixed (PR #83), deployed 8 Dec: finder links keep their country filter, and logging in returns to the page. Not yet retested on the live site. |
| 36 | Claude | University finder (UNI) | Student | Backend item for Ibrahim: fee sources and "checked" dates still leak to students on the server side. (1) The student course data sent to the browser includes `tuition.sourceUrl` and `tuition.verifiedOn` (`StudentCourse` in `src/features/university-finder/server/universities.ts`), even though the redesigned finder card no longer shows them. (2) The student shortlist export (CSV and PDF) has "Fee source" and "Fee checked on" columns, and the PDF prints "Fee source: …". (3) The AI explanation payload sent to the model includes `feeCheckedOn`, so the assistant can repeat it. CLAUDE.md: fee sources and verified dates are staff-only. Found while planning the student portal redesign (batch 3, 3 Dec); related to #13 | High | Fixed (PR #72), deployed 8 Dec: sources and checked dates are removed from student course data, the shortlist CSV/PDF and the AI payload. Not yet retested on the live site. |
| 37 | Claude | Parent or guardian approval (`/guardian`) | Parent | Parent visiting /guardian sees student wording ("Ask a parent or guardian to approve your account… Your account doesn't need a parent's approval."). Found while checking the parent view of the redesigned portal (batch 3, 3 Dec); parents reach it only by typing the address | Low | Fixed (PR #84), deployed 8 Dec: parents who open /guardian go to their own home. Not yet retested on the live site. |
| 38 | Haider + Claude | Student portal, parent accounts | Parent | Backend item for Ibrahim: parent accounts can open student pages directly (documents vault shows a student checklist to the parent); access rules should match the parent menu (Home, Forms to sign, Payments, Notifications, Help, Profile, Settings). The redesigned menu hides the other pages from parents (frontend only, 4 Dec), but typing an address still opens them | Medium | Fixed (PR #75), deployed 8 Dec: parents can open only the pages in their menu; other addresses are refused. Not yet retested on the live site. |
| 39 | Claude | University finder (UNI) | Student | Backend item for Ibrahim: AI results explanation receives fit 'Target' when grades can't be compared; it should receive 'unknown'. The finder page now shows "Fit unknown" for these results (frontend only, 4 Dec), but the matching still returns `fit: "target"` with the reason "No grade comparison possible…", and that is what "Explain these results" sends to the model | Medium | Fixed (PR #85), deployed 8 Dec: matching returns "unknown" and the AI is told never to call it Reach, Target or Safe. Not yet retested on the live site. |
| 40 | Claude | Partner dashboard, Supervisors (VINT) | Partner | Backend item for Ibrahim: Partner dashboard should list current supervisors (name, role); the page only has member IDs and a count. Found in the partner review (frontend redesign, 5 Dec); the Add box is unchanged until the data is there | Low | Fixed (PR #87), deployed 8 Dec: the partner dashboard lists supervisors with name, role and safeguarding status. Not yet retested on the live site. |
| 41 | Claude | Guardian consent (AUTH-08) | Student (under 18) | Backend item for Ibrahim: a student waiting for a parent who turns 18 can stay stuck. Their account only becomes active inside `assertGuardianConsent` when they try a blocked action, but since the under-18 review (5 Dec, frontend only) those actions (Upload, photo, Apply, Book, Buy, Continue to payment) are disabled up front from the session status, so the attempt never happens. Re-check the age when the session loads (or in a daily job) and move the account to active | Medium | Fixed (PR #76), deployed 8 Dec: a waiting student who turns 18 is activated when their session loads. Not yet retested on the live site. |
