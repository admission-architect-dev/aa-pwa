# Server Base Implementation Plan (RBAC-01, AUD-01 and the SRD 2.3 / 2.4 / 5.3 rules)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every future feature one safe, tested way to talk to the server and the database, so features only write their own business rules.

**Architecture:** Every Server Action and Route Handler is created with `defineAction` / `defineRoute`, which run one shared check (validate → authenticate → authorise → rate limit → handler, where the handler checks ownership). Data access lives in `src/features/<module>/server/` and uses a cached Mongoose connection with injection protection. Errors use the SRD standard body with a request ID. Expected failures are values (`AppError`), never stack traces.

**Tech Stack:** Next.js 16.4.6 (Cache Components on), React 19.3, TypeScript strict, Zod 4, Mongoose 9, Vitest, mongodb-memory-server (tests only), GitHub Actions.

**Spec:** `docs/BACKEND_SRD.md` §2.3 API conventions, §2.4 Next.js and MongoDB security rules, §3.2 RBAC-01/02, §4.18 AUD-01, §5.3 Security, §5.10 GUARD-01/03/16. Ported from the reviewed TAA Backend implementation (108 tests), adapted to v1.3.

## Global Constraints

- Branch `feature/RBAC-01-server-base`; commit messages start with the requirement ID they cover (`RBAC-01:`, `AUD-01:` …); do not push or merge without the developer's approval.
- Changes to permissions need **two human reviewers** (CLAUDE.md git workflow, SRD 5.3).
- "Every endpoint declares the permission it requires; endpoints without a declaration fail the build." (RBAC-01)
- "Queries are always scoped by the caller … never a filter built from raw client input"; other people's records return **404, not 403** (RBAC-02).
- "Validate with Zod first, enable Mongoose strictQuery and sanitizeFilter, and reject keys starting with $ or containing dots in user input." (SRD 2.4)
- "Unknown fields rejected (whitelist mode); maximum body size 1 MB." (SRD 5.3)
- Standard error body `{ error: { code, message, details, requestId } }`; stack traces never returned; every request gets a `requestId` (SRD 2.3).
- Route Handlers live under `/api/v1` (SRD 2.3). UI mutations use Server Actions.
- IDs exposed to clients are UUIDv7 (SRD 2.3/2.4).
- Audit fields: "timestamp, actor ID and role, action, target type and ID, IP, user agent, requestId, before/after" (AUD-01).
- Rate limits stored in MongoDB with TTL indexes and atomic `$inc` (SRD 2.1); responses include `Retry-After` (SRD 5.3).
- No auth library yet (open decision #12): the session lookup returns "nobody signed in", so permission-protected entry points answer 401 until AUTH lands.

## Review Focus

- **Operator injection** (`{"$ne": null}`, `{"a.b": 1}` keys) reaching a query through an action input. Pinned by Task 3 and Task 4 tests.
- **An entry point that skips the check** (someone exports a raw `async function` from `actions.ts` or a `route.ts`). Pinned by the RBAC-01 registry test in Task 5.
- **Database down**: actions return a standard 503, not a hang or a stack trace; signed-out callers are refused before any database work. Pinned by Task 4 tests.
- **Retry storms / parallel requests** beating a limit (GUARD-16). Pinned by a 30-parallel-request rate-limit test in Task 4.
- **Build without a database or secrets** in CI (`APP_ENV=test`). Pinned by the CI workflow in Task 6.

---

### Task 1: Errors, request IDs and shared validation (SRD 2.3, 2.4, 5.3)

**Files:** Create `src/lib/errors/app-error.ts`, `src/lib/http/request-meta.ts`, `src/lib/validation/common.ts` (email, person name, safe record keys, `strictInput()`), `src/lib/pagination/cursor.ts`, `src/lib/time/clock.ts`; tests beside each.

**Interfaces (produced):** `AppError(code, message, details?)`, `ERROR_CODES` (SRD Appendix B), `toErrorBody(error, requestId)`; `RequestMeta { requestId, ip, userAgent }`, `requestMetaFromHeaders(headers, trustedHops)`; `safeKeySchema` (no `$`, no `.`); `Clock { now() }`, `systemClock`.

- [ ] Tests first: unknown error → generic 500 body with no stack; well-formed incoming `X-Request-Id` kept, malformed replaced; `X-Forwarded-For` trusted only for configured hops; `safeKeySchema` rejects `$ne` and `a.b`; cursor tamper → VALIDATION_FAILED.
- [ ] Implement, tests green. Commit `RBAC-01: standard error body, request IDs and shared validation`.

### Task 2: Roles and permissions (SRD 3.1, 3.2)

**Files:** Create `src/lib/permissions/permissions.ts`, `src/lib/permissions/roles.ts`, `src/lib/auth/session.ts` (stub), tests.

**Interfaces:** `ROLES` (student, parent, mentor, partner, content_editor, admin, super_admin; "guest" = not signed in), `PERMISSIONS` (start: `lead:read`, `lead:update`, `content:manage`, `cost-rates:manage`, `audit:read`, `user:read`, `role:assign`), `permissionsFor(role)`, `SessionUser { id, role, permissions }`, `getSessionUser(headers): Promise<SessionUser | null>` (returns null until AUTH).

- [ ] Tests: each role's permissions; admin cannot `role:assign`, super_admin can.
- [ ] Commit `RBAC-01: roles and permission map`.

### Task 3: MongoDB connection and base schema (SRD 2.4)

**Files:** Create `src/lib/db/connect.ts`, `src/lib/db/base-schema.ts`; add `mongoose`, `uuid`; dev `mongodb-memory-server`.

**Interfaces:** `connectDb(uri)` (one cached connection per mongoose instance, pool 10, 5 s timeouts), `withTransaction(work)`, `op({...})` (marks our own operators trusted), `defineModel(name, schema)`, `ID_FIELD` (UUIDv7), `BASE_SCHEMA_OPTIONS` (strict, timestamps).

- [ ] Tests (in-memory replica set): an untrusted `{ "$ne": … }` in a filter is neutralised; our `op()` operators work; transactions commit/roll back.
- [ ] Commit `RBAC-02: MongoDB connection with sanitizeFilter, strictQuery and UUIDv7 ids`.

### Task 4: The shared access check, rate limits and audit log (RBAC-01/02, AUD-01, GUARD-03)

**Files:** Create `src/lib/access/{guard,define-action,define-route,prepare-database,defer}.ts`, `src/lib/rate-limit/rate-limit.ts`, `src/lib/audit/{audit-entry.model,record-audit}.ts`, `src/lib/server-deps.ts`, `tests/helpers/test-env.ts`, tests.

**Interfaces:** `GuardDefinition { name, access: public | authenticated | permission | job, input, rateLimit?, handler }`; `runGuarded(def, rawInput, request, deps)` → `{ ok, data } | { ok: false, status, error, retryAfterSeconds? }`; `defineAction(def)`; `defineRoute({ ...def, source })`; `hitRateLimit(bucket, subject, rule, clock)`; `recordAudit({ actor: { id, role } | guest | system, action, targetType, targetId, ip, userAgent, requestId, before, after })`.

- [ ] Tests: invalid input → 400 with field details; unknown fields → 400 (whitelist, SRD 5.3); signed-out caller of a permission action → 401 before any DB work; 30 parallel requests against a limit of 5 → exactly 5 allowed (GUARD-16); DB unreachable → 503 `DEPENDENCY_UNAVAILABLE`; audit entries can't be updated or deleted through the app; body over 1 MB → 400.
- [ ] Commit `RBAC-01: shared access check for Server Actions and Route Handlers`, then `AUD-01: append-only audit log`.

### Task 5: Health route and the RBAC-01 registry test

**Files:** Create `src/app/api/v1/health/route.ts`; `tests/integration/rbac-registry.test.ts`.

- [ ] Registry test imports every `src/**/actions.ts` and `src/app/**/route.ts` and fails if any exported function was not created by `defineAction`/`defineRoute` (the acceptance test: "add a route without a decorator and confirm CI fails" is demonstrated with a temporary fixture inside the test).
- [ ] `GET /api/v1/health` → `{ status, database }` with `Cache-Control: no-store` and `X-Request-Id`; 503 body when the database is down.
- [ ] Commit `RBAC-01: route registry test and /api/v1/health`.

### Task 6: Security headers and CI (SRD 2.4, 5.3, GUARD-01)

**Files:** Modify `next.config.ts`; create `.github/workflows/ci.yml`; update `.env.example`, `src/config/env.ts` (`TRUST_PROXY_HOPS`).

- [ ] Headers on every page: CSP (see open question 1), `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (camera/microphone off everywhere for now; speaking pages enable the microphone later), `frame-ancestors 'none'`, HSTS in production, no `X-Powered-By`.
- [ ] CI on every PR and push to `main`: `pnpm install --frozen-lockfile`, lint, typecheck, test, build with `APP_ENV=test`; uses only GitHub's official `actions/checkout`, `actions/setup-node` and `pnpm/action-setup`, pinned to commit SHAs.
- [ ] Verify headers under `next start`; full checks green. Commit `RBAC-01: security headers and CI checks`. Do not push.

---

## Open questions (need your answer before Task 6 / Task 3)

1. **CSP nonce vs Partial Prerendering.** SRD 2.4 asks for a per-request nonce, and 5.3 says "no inline scripts". With Next.js, nonces force every page to render per request, which switches off the static, prerendered pages that Cache Components gives us (the Next.js docs say PPR is incompatible with nonces). Options: (a) nonces, everything dynamic; (b) Next.js experimental hash-based CSP (SRI), static pages kept, experimental; (c) a strict CSP without nonces now (`'unsafe-inline'` for scripts), recorded as a known gap, revisited before launch. **Recommendation: (c) now, try (b) in a follow-up, and raise the SRD conflict with Haider.**
2. **Packages to approve:** `mongoose`, `uuid` (runtime); `mongodb-memory-server` (tests only; its install script stays blocked by pnpm and it downloads a ~800 MB MongoDB binary to a cache the first time tests run). `mongodb-memory-server` has an install script, so CLAUDE.md asks for a SkillSpector scan, which isn't set up on this machine.
3. **SRD inconsistency to flag:** RBAC-03 still talks about refresh tokens and a 15-minute access-token window (v1.0 wording), but v1.3 AUTH uses database sessions that are revoked immediately. Not built here; noted for Haider.

## Not in this branch

Auth library and sign-in (decision #12), Agenda worker and job locks (GUARD-10), quotas and AI gateway (GUARD-05 to -14), idempotency keys (with PAY/MOCK), JSON-Schema validators inside MongoDB (added per collection with each feature), Atlas least-privilege audit role (Atlas setup, backend developer), daily audit export (AUD-02, needs the worker).
