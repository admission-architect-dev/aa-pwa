---
title: "Database and Live Lectures Plan"
subtitle: "Admission Architect PWA · v1.0 · 17 November 2026"
---

# Purpose and status

This plan covers two topics only: **the database** and **live lectures for virtual internships**. It sits alongside the Backend SRD (v1.2) and does not replace it. Where details differ, the SRD wins for requirements; this plan wins for the setup and timing decisions below.

| Topic | Decision | Status |
|---|---|---|
| Database | MongoDB only, hosted on MongoDB Atlas | **Build now** on the free tier (development and testing only) |
| Live lectures | Self-hosted Jitsi video plus optional per-course tools | **Plan only.** Not to be developed in the current build phase |
| Ownership | Database and backend setup are owned by the backend developer | Backend developer follows this plan and SRD sections 2, 4, 5 and 9 |

# Part A: Database

## A1. What MongoDB Atlas is

MongoDB Atlas is MongoDB itself, run in the cloud by the MongoDB company. Nothing is installed on our computers or servers. The app connects to it with one secret connection link (`MONGODB_URI`). Moving from the free plan to a paid plan later only changes that link; no code changes.

## A2. Plan by stage

| Stage | Atlas plan | Approx. cost | What it gives | Use it for |
|---|---|---|---|---|
| 1. Build and test (now) | **M0 Free** | $0 | 512 MB storage, shared machine, **no automatic backups** | Development and testing with fake data only |
| 2. Launch | **Flex** | about $8–30 per month, capped | 5 GB storage | First real students and payments |
| 3. Growth | **M10 dedicated** | about $58 per month | Own machine, continuous backups and point-in-time restore | When usage or data size grows |

**Move from Stage 1 to Stage 2 when any of these happens:** the first real student data or payment is about to be stored; storage passes about 400 MB; or the launch date is two weeks away. Prices are approximate and must be checked on the Atlas pricing page at the time.

## A3. Rules for the free tier (Stage 1)

1. **No real student data on M0.** Use fake (seed) data only. M0 has no backups, so anything stored there can be lost.
2. **Keep a simple backup anyway:** export the database weekly with `mongodump` to a private, encrypted location, so test content (question banks, programme templates) is not lost.
3. **Separate databases:** `aa_dev` for development and `aa_test` for automated tests. Production will be a separate cluster at Stage 2, never the M0 cluster.
4. **Watch the limits:** 512 MB storage and a limited number of connections. Close connections properly and reuse one connection per server process.

## A4. Setup checklist (backend developer)

| # | Step | Done |
|---|---|---|
| 1 | Create the Atlas account with the project email, and turn on two-factor login | ☐ |
| 2 | Create project **aa-pwa** and a free **M0** cluster in the region closest to Pakistan and the Gulf that offers M0 | ☐ |
| 3 | Create a database user for the app with read/write access to `aa_dev` and `aa_test` only (no admin rights); generate a strong password | ☐ |
| 4 | Network access: allow only the developers' current IP addresses. **Do not use 0.0.0.0/0** (open to the whole internet) | ☐ |
| 5 | Put the connection link in `.env.local` as `MONGODB_URI`. Never commit it to GitHub and never prefix it with `NEXT_PUBLIC_` | ☐ |
| 6 | Add Mongoose with strict schemas; enable `strictQuery` and `sanitizeFilter` | ☐ |
| 7 | Create the required indexes (unique, TTL, and later vector search) from code, so every developer gets the same database | ☐ |
| 8 | Write a seed script that fills `aa_dev` with fake users, universities and sample questions | ☐ |
| 9 | Set up the weekly `mongodump` backup | ☐ |
| 10 | Share the connection details with teammates privately (password manager or direct message), never in the repo or a group chat | ☐ |

## A5. Database rules that matter most

These come from SRD section 2.4 and are repeated here because they decide whether the app is safe:

- **No double bookings or over-selling:** every limit (seats, slots, coupons, attempts, quotas) uses a unique index or a single atomic update, never "read, check, then write".
- **Money changes in one go:** payment → entitlement → booking happens inside a transaction, or as a job that can safely be re-run.
- **No injection:** never pass raw request data into a query; validate with Zod first.
- **Least access:** the app's database user cannot delete the audit log.
- **Always scoped:** every query includes the logged-in user (or their role scope), so one student can never load another student's data.

## A6. Collections

The full list of collections and key fields is in SRD section 9 (Core Data Model). Start with the Phase 1 collections: users, sessions, guardianLinks, profiles, leads, bookings, products, orders, entitlements, mockItems, mockAttempts, conversations, documents, notifications, auditLog, configSettings.

# Part B: Live lectures for virtual internships (plan only)

> **Status: planned, not to be built yet.** This part records the agreed design so it can be built in a later phase. Developers and AI coding assistants should not start this work until it is approved.

## B1. What a live session is

Every live session has the same core, for every course:

- Video (instructor camera; students can switch camera on when asked)
- Screen sharing for slides (PPT), demos and software
- Chat, raise hand and quick polls
- Attendance recorded automatically from who stays in the session
- Recording link saved to the session (optional)

## B2. Extra tools per course (switched on by an admin per programme)

| Course type | Extra tool | Why |
|---|---|---|
| AI, data science | Shared Python code editor | Instructor hands control to a named student, who writes the next part; code runs for everyone. Supports pandas, NumPy and matplotlib in the browser |
| Blockchain | Shared code editor (Solidity or JavaScript) | Optional; useful for smart-contract exercises |
| Medicine, business, law and other non-coding courses | None | Camera, slides and screen share are enough |

No new code is needed to add a course; the admin chooses its tools when creating the programme.

## B3. Recommended free setup

| Part | Tool | Cost |
|---|---|---|
| Video, screen share, chat | **Jitsi Meet**, self-hosted (open source) | $0 software |
| Server | **Oracle Cloud Always Free** virtual machine (4 CPU cores, 24 GB memory) | $0 |
| Shared code editor | Yjs + CodeMirror (open source) | $0 |
| Editor sync server | Hocuspocus (open source), on the same Oracle server | $0 |
| Running Python code | Pyodide, inside each student's browser (nothing runs on our server) | $0 |
| AI help in the lab | Groq free tier, through the app's AI gateway | $0 within free limits |

The only real cost is a developer's setup time (about one day for the server) and occasional updates.

## B4. Is it good enough for 25+ students?

Yes, with these settings:

- Students join with **camera off by default**; the instructor shares camera and screen. This keeps bandwidth low.
- One Oracle free server should handle a class of 25–50 in this mode; confirm with a test session before the first cohort.
- If several classes run at the same time, or most students need cameras on, plan for a second server or a small paid server.

The free JaaS plan (hosted Jitsi) is **not** suitable: it covers only 25 users per month in total, so one class would use it up.

## B5. Until the Jitsi server exists

Run the first internship sessions with ordinary meeting links:

| Option | Free limit |
|---|---|
| meet.jit.si (public Jitsi) | No time limit; organiser signs in |
| Google Meet | 60 minutes for groups of 3 or more |
| Zoom | 40 minutes |

Attendance in this interim period is taken manually or from the meeting tool's participant list.

## B6. Security rules for when it is built

- Only enrolled students and the assigned instructor can join; the app issues a short-lived, signed room pass (Jitsi supports signed tokens).
- Editing control is enforced by the sync server, not just hidden in the screen.
- Student code never runs on our servers (browser only).
- Under-18 safeguarding rules from SRD VINT-11 apply (logged chat, no personal contact details).
- Full requirements: SRD section 4.19 (LAB-01 to LAB-09).

## B7. Before this is built (preparation that can start any time)

| # | Task | Why |
|---|---|---|
| 1 | Create the Oracle Cloud free account and try to create the free server | Needs a card for identity checks, and free servers are sometimes unavailable in a region; find out early |
| 2 | Choose the first internship programme and whether it needs the code editor | Decides what is built first |
| 3 | Decide the subdomain for video (e.g. meet.theadmissionarchitect.com) | Needed for the server's security certificate |

# Part C: Decision log

| Date | Decision |
|---|---|
| 17 Nov 2026 | Database is MongoDB only, on Atlas; free M0 for building and testing; paid tier before real student data |
| 17 Nov 2026 | Backend and database development owned by the backend developer |
| 17 Nov 2026 | Live lectures: Jitsi self-hosted on Oracle Always Free, with per-course optional tools; plan only, not built now |
| 17 Nov 2026 | AI provider for launch: Groq free tier through the AI gateway |
