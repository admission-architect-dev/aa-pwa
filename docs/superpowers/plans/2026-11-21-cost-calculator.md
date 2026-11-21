# COST Calculator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public UK monthly living-cost calculator whose rates Super Admins can update without a code release (COST-01, COST-02).

**Architecture:** `src/features/cost` holds a pure calculation function shared by browser and server, versioned rate tables in MongoDB, and a Super Admin draft-and-publish screen. The public page loads the current table through a tagged cache and updates totals instantly in the browser; `POST /api/v1/cost/calculate` is the authoritative server calculation.

**Tech Stack:** Next.js 16 (Cache Components), TypeScript, Zod 4, Mongoose 9, Vitest with `mongodb-memory-server`.

**Spec:** `docs/BACKEND_SRD.md` section 4.7, plus decisions below. Earlier reference code (adapt, don't copy blindly): `TAA Backend/src/features/cost`.

## Global Constraints

- Monthly UK living costs across four categories: housing, food, transport and daily life, clothing and personal. **Tuition is excluded.**
- Rates are per country, city tier (city centre / suburbs) and option. Amounts are integer minor units with a currency; every table has a version and effective date.
- A changed rate is used by the next calculation; published versions never change.
- All options are validated against the table. The calculation is deterministic.
- **Never invent real living costs.** Test values are fake and live only in test fixtures; nothing is seeded. Golden values need Haider's sign-off.
- Business timers use `deps.clock`. Collection name: `costRateTables`. Brand: Admission Architect only.

## Decisions (grilling, 2026-11-21)

1. This branch ships COST-01 and COST-02. COST-03 (currency) and COST-04 (saved results) wait until after launch.
2. Haider or the team supplies the UK amounts; until a table is published, the page shows "coming soon" with a counsellor link.
3. Super Admins (`cost-rates:manage`) edit a draft, then publish with an effective date. Each publish is a new locked version with an audit entry.
4. Questions: city tier; **Housing:** accommodation (own apartment, shared house, university halls); **Food:** groceries, eating out; **Transport and daily life:** commute, mobile plan, entertainment, gym; **Clothing and personal:** shopping.
5. The browser recalculates instantly with the same code; the server endpoint stays authoritative.
6. The result links to `/contact?utm_source=cost-calculator`. No personal data or choices are stored.
7. Every result says it is an estimate, excludes tuition, and shows the rates' date.

## Review Focus

1. A client sends made-up amounts or unknown options to the server: amounts are never accepted, and unknown keys get a 400.
2. Amounts typed as `19.99`, `12.345`, `1e3`, `-5`, blank or very large: `19.99` becomes exactly 1999 pence; everything else gets a field error.
3. Two Super Admins publish at once: unique versions, one draft consumed, no half-published table.
4. A table effective next month: the current table stays live until that date; with no effective table the page shows "coming soon".
5. Someone tries to change a published version through any model path: refused.

---

### Task 1: Calculation and rate structure (COST-02)

**Files:**
- Create: `src/features/cost/constants/cost.constants.ts`, `schemas/cost.schema.ts`, `types/cost.types.ts`, `utils/calculate-cost.ts`, `utils/money.ts`
- Test: `src/features/cost/utils/calculate-cost.test.ts`, `utils/money.test.ts`, `tests/fixtures/cost-rate-table.fixture.ts`

**Interfaces:**
- Produces: `UK_COST_STRUCTURE`; `calculateCost(table, { cityTier, selections })`; `poundsToMinor(text: string): number | null`; `formatMoney(minor, currency)`; `calculateCostSchema`, `costAmountsSchema`.

- [ ] **Step 1: Write failing tests:** fixture total and four subtotals; missing, unknown and extra selections reported; integer-only; Review Focus 2.
- [ ] **Step 2: Run `pnpm vitest run src/features/cost`.** Expected: FAIL (module not found).
- [ ] **Step 3: Implement.** Parse money from a strict `^\d{1,6}(\.\d{1,2})?$` string without floating point.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `COST-02: calculation, money parsing and UK rate structure`.

### Task 2: Versioned rate tables and server calculation (COST-01, COST-02)

**Files:**
- Create: `src/features/cost/server/cost-rate-table.model.ts`, `server/cost-service.ts`, `server/cost-queries.ts`, `src/app/api/v1/cost/calculate/route.ts`
- Test: `tests/integration/cost.test.ts`

**Interfaces:**
- Produces: `CostRateTableModel`; `findActiveTable(country, clock)`; `getCachedCostOptions(country)`; `calculateCostDefinition` (public, 60 per IP per minute); `COST_RATES_CACHE_TAG`.

- [ ] **Step 1: Write failing tests:** Review Focus 1, 4 and 5; response has total, four subtotals, version and effective date; no table → 404 standard body.
- [ ] **Step 2: Run `pnpm vitest run tests/integration/cost.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Block query and document updates or deletes on non-draft tables with hooks, including `bulkWrite`. Unique index on `{ country, version }` for published tables and a partial unique index for one draft per country.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `COST-01/02: versioned rate tables and server calculation`.

### Task 3: Super Admin draft and publish

**Files:**
- Create: `src/features/cost/server/cost-admin.ts`, `server/actions.ts`, `components/rate-table-editor.tsx`, `src/app/(admin)/admin/cost-rates/page.tsx`
- Modify: `src/app/(admin)/admin/settings/page.tsx`
- Test: `tests/integration/cost.test.ts`

**Interfaces:**
- Produces: `saveCostDraftDefinition`, `publishCostDraftDefinition` (`cost-rates:manage`).

- [ ] **Step 1: Write failing tests:** signed-out 401; Admin and Mentor 403; incomplete draft can't publish; publish creates the next version, retires the replaced table once effective, audits it, and the next calculation uses it; earlier version unchanged; Review Focus 3.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** in a transaction; call `updateTag(COST_RATES_CACHE_TAG)` after commit. The editor starts from the latest version's amounts. `/admin/settings` links to it only for users with the permission; others get 404 on the page.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `COST-01: Super Admin draft and publish for rate tables`.

### Task 4: Public calculator

**Files:**
- Create: `src/features/cost/components/cost-calculator.tsx`
- Modify: `src/app/(public)/cost-calculator/page.tsx`

- [ ] **Step 1: Build the page:** prerendered shell, options in Suspense, "coming soon" and "temporarily unavailable" states, instant total with an `aria-live` summary, four subtotals, Decision 7 wording, and the Decision 6 link.
- [ ] **Step 2: Verify in the running app** on a throwaway database with fake rates: no table, publish, calculate, change a rate, phone and desktop widths, no console errors.
- [ ] **Step 3: Commit** `COST-02: public calculator page`.

### Task 5: Rates sheet and finish

**Files:**
- Create: `docs/COST_RATES_TO_FILL.csv`
- Modify: `docs/RISK-REGISTER.md`

- [ ] **Step 1: Create the sheet:** one row per option with empty city centre and suburbs columns, plus source and date notes.
- [ ] **Step 2: Update the risk register:** real rates and Haider's golden-value sign-off are a launch blocker; COST-03 and COST-04 deferred.
- [ ] **Step 3: Run** `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` with `APP_ENV=test`. Expected: all pass.
- [ ] **Step 4: Commit** `COST-01: rates sheet and launch risks`.
