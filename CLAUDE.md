# Admission Architect PWA — project instructions for Claude Code

@AGENTS.md

Read this file fully before every task. It applies to everyone working in this repo (developers and AI assistants).

> **⚠️ FIRST CHECK, EVERY SESSION: is the Project Foundation (FOUNDATION-01) merged?**
> It is done only if `src/app/layout.tsx` is not empty, `docs/FOUNDATION_DONE.md` exists, and `pnpm build` passes on `main`.
> If it is NOT done: do not start any feature work and do not try to "fix" build errors from the empty starter files. Ask the developer whether they are the person assigned to FOUNDATION-01. If yes, follow `docs/TEAM_SETUP_GUIDE.md` Part 0. If no, help only with setup (Parts 1 and 2) and tell them to wait until the foundation is merged, then Fetch → Pull.

## What we are building

Admission Architect is a study-abroad platform for students worldwide (legal entity: Admission Architect (registered legal name [TBC]), Lahore). This repo is the **Next.js Progressive Web App** that replaces the earlier Flutter/Firebase final-year-project app. Modules: auth with guardian consent for under-18s, profiles, leads, mentor bookings, payments and entitlements, university finder, cost calculator, mock tests (IELTS, GRE, GMAT, SAT, LNAT, UCAT), IELTS Speaking AI, AI knowledge base and support assistant, virtual internships with a live interactive coding lab, application tracker, document vault, service requests, notifications, CMS, admin, audit, psychometric (RIASEC) test.

## Source documents (single source of truth)

- `docs/BACKEND_SRD.md` — **Backend Software Requirements Document v1.3**. Every feature has requirement IDs (e.g. `AUTH-03`, `MOCK-07`, `LAB-05`, `GUARD-04`) with validation rules and an acceptance test. Build to these. If a requirement is unclear or conflicts with the code, stop and ask; do not invent behaviour.
- `docs/Admission_Architect_Frontend_Style_Guide.docx` — folder structure, feature-first modules, thin routes, server-by-default. Follow it for every file you create.
- `docs/DATABASE_AND_LIVE_LECTURES_PLAN.md` — database setup stages (MongoDB Atlas free M0 for build/test, paid tier before real student data) and the live-lectures design. **The live lectures / interactive lab (SRD 4.19, LAB-01 to LAB-09) is plan only: do not build it until it is approved.**
- Items marked **[TBC]** in the SRD are business decisions: implement them as configurable settings, never hard-coded values.

## Framework rule

- Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS 4, pnpm. Check `package.json` for exact versions.
- **Database: MongoDB only** (MongoDB Atlas) with Mongoose strict schemas. Follow SRD 2.4 "MongoDB integrity and security rules": unique indexes or atomic conditional updates for every limit, transactions for multi-step money changes, sanitised filters (no NoSQL injection), least-privilege DB users. Background jobs use Agenda (MongoDB-backed) in a separate worker. Vector search: Atlas Vector Search.
- **AI providers** only through the AI gateway in `src/lib/ai/` (server-only): Groq free tier primary, Cloudflare Workers AI fallback; never call a provider directly from a feature, and never use a free tier whose terms allow training on prompts.
- **Always follow the official Next.js documentation for the installed version**: read the bundled docs in `node_modules/next/dist/docs/` before writing Next.js code (`next dev` keeps a managed block in `AGENTS.md` pointing there; commit that file when it changes). Do not rely on memory of older Next.js versions (e.g. `middleware.ts` is now `proxy.ts`; `pages/` router patterns do not apply).
- React: official react.dev docs.

## Commands

- `pnpm install` · `pnpm dev` · `pnpm build` · `pnpm lint`
- Add test and typecheck scripts (`pnpm test`, `pnpm typecheck`) in the first setup task and run them before every commit.

## Non-negotiable security rules (SRD Section 2.4 and 5.10)

1. **Never trust the client.** Prices, scores, timers, entitlements, roles and IDs are decided on the server.
2. **No secrets in the browser.** Never put a secret in a `NEXT_PUBLIC_` variable or a Client Component. Files that touch the database, secrets or third-party APIs start with `import 'server-only'`.
3. **Data Access Layer.** All DB access goes through `src/features/<module>/server/` functions that verify the session, check permission and ownership, and return a minimal DTO. Pages, Server Actions and Route Handlers never query the DB directly.
4. **Every Server Action is a public endpoint**: validate input with Zod and re-check auth inside it.
5. **`proxy.ts` is convenience only**, never the only access check.
6. **Never cache user-specific data** in shared caches (`cacheComponents` is on).
7. Answer keys, internal notes, partner/commission data and tokens never reach the client.
8. Webhooks: verify signature on the raw body before parsing; hand heavy work to the worker.
9. Every paid outbound call (AI, speech, SMS, email) reserves quota first, has server-locked model/token limits, capped retries, and respects the kill switch.
10. Student code in the live lab never runs on our servers (browser sandbox or isolated execution service only).
11. MongoDB queries are always scoped by the caller and built from Zod-validated values only.
12. Money as integer minor units + currency; IDs exposed to clients are UUIDs; errors use the standard error body.

## Product rules

- Student-facing outputs never show pathway providers, internal routing, commission, partner tiers, POC/portal details, or notes on where information was verified.
- University tuition fees come from the university's own programme page (or official fees page) and store the source URL and verified date (staff-only fields).
- Mock and AI scores are always labelled as estimates, never official scores.
- AI answers come from approved knowledge-base sources with citations first. Only when no source covers a study-abroad question may the assistant give a general answer, always labelled "General answer, not from our guides", with no figures, fees, deadlines, visa rules or links and a pointer to the official page (mixed mode, decided 2026-11-28). Off-topic questions are refused; never admission or visa guarantees.

## Git workflow

- Never commit to `main`. One branch per requirement or small group: `feature/AUTH-01-register`, `fix/BOOK-02-double-booking`.
- Commit messages start with the requirement ID: `AUTH-01: email registration with validation`.
- Open a pull request; it needs one human approval. Changes to auth, payments, scoring, certificates, permissions or the lab sandbox need two.
- A requirement is done only when its SRD acceptance test passes (Definition of Done, SRD 10.2).

## Before adding any third-party code

Before installing a new npm package with install scripts, a skill, a plugin, an MCP server or code copied from a repo, scan it with NVIDIA SkillSpector (`skillspector scan <path-or-url> --recursive --no-llm`), review real HIGH/CRITICAL findings, and get approval. Prefer well-maintained packages; keep the lockfile committed.

## Project skills (installed in `.claude/skills/`, pinned in `skills-lock.json`)

Use the right skill for each step. All were scanned with SkillSpector before being added. Full list and reasons: `docs/TEAM_SETUP_GUIDE.md`.

- Planning: `grill-me` (clarify a vague task), `writing-plans`, `executing-plans`
- Building UI: `frontend-design`, `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines`
- Next.js: `next-dev-loop` (verify every change in the running app), `next-cache-components-optimizer`, `next-bundle-optimizer`
- Database (backend developer): `mongodb-schema-design`, `mongodb-connection`, `mongodb-query-optimizer`, `mongodb-search-and-ai`
- Quality: `test-driven-development`, `systematic-debugging`, `webapp-testing`, `playwright-best-practices`, `verification-before-completion`
- Finishing: `requesting-code-review`, `receiving-code-review`, `finishing-a-development-branch`
- Security gate: `skillspector-security-gate` before adding any third-party skill, plugin, MCP server or package with install scripts

Security plugins (Trail of Bits, enabled in `.claude/settings.json` after you trust the folder):
- Before opening a PR: `differential-review` on the diff, and `spec-to-code-compliance` against the relevant SRD section.
- Weekly / before release: `static-analysis` (Semgrep, CodeQL), `supply-chain-risk-auditor`, `insecure-defaults`, `sharp-edges` on config and auth code.
- Use `property-based-testing` for scoring, pricing, slot generation and limits.

Do not add, update or remove project skills without SkillSpector review and approval.

## How to work on a task

1. Read the SRD requirement(s) and the Style Guide section for the feature folder. Create the branch first.
2. Write a short plan (`writing-plans`) and wait for the developer's OK, then implement in the feature folder; keep routes thin.
3. Write unit tests for logic and an integration test for the acceptance test; add a parallel test for any limit.
4. Run lint, typecheck and tests, and verify in the running app (`next-dev-loop`). Fix all failures.
5. Summarise what changed, which requirement IDs are covered, and anything left [TBC]. Commit, but never push or merge without the developer's approval.
