# Frontend redesign batch 2: About us and Study-in destination pages — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `/about` to match `docs/design/screens/Public-About.dc.html`, and add the destination pages `/study-in/[country]` to match `Public-Destination.dc.html`, then turn the home page postcards into links to them.

**Architecture:** Both are public, static, server-rendered pages: no database, no new server code. Destination content lives in one typed content file, so each country is data, not a new page. Sections reuse the batch 1 kit (`SectionHeader`, `Card`, `ArchImage`, `buttonClassName`) and the hero video component, generalised to any background reel.

**Tech Stack:** Next.js 16.4 App Router (`generateStaticParams`, `dynamicParams = false`), React 19.3, Tailwind 4.3, `next/image`, Vitest with `renderToStaticMarkup`. No new packages.

**Spec:** `docs/design/README.md`, `docs/design/screens/Public-About.dc.html`, `docs/design/screens/Public-Destination.dc.html`, `docs/design/destinations-content.md` (final destination copy). Approved with updates on 2026-12-03; those updates are folded in below and win over anything else.

**Branch:** `feat/frontend-redesign-public-pages`, cut from `feat/frontend-redesign-foundation` (batch 1 is not merged yet, and this batch needs its UI kit). If batch 1 merges first, rebase onto `main`.

## Global Constraints

- Look, layout and copy only. No edits under `src/features/*/server`, `src/lib`, models, auth or payments. No new database reads.
- No invented facts. Destination copy comes from `docs/design/destinations-content.md` exactly as written: no `[bracketed]` placeholders anywhere on these pages and no added figures.
- Nothing from `docs/design/destinations-sources.md` ever appears on a page (staff only): no sources, government links or "checked on" dates.
- Mentors are never described as having studied abroad (owner, 2026-12-03).
- No admission or visa guarantees in any copy.
- Mobile first: works at 390 px with no sideways scroll; touch targets ≥ 44 px; text contrast ≥ 4.5:1.
- Join buttons use `getJoinLink()` (sign-up open: "Start your plan, free" → `/register`; closed: waitlist).
- Background video: same rules as the home hero (muted, loop, inline, poster, never plays under reduced motion, visible pause button).
- Never link to a page that doesn't exist; no `href="#"`.

## Review Focus

1. **Unknown country** (`/study-in/france`): must be a 404, not an empty template. Test in Task 4.
2. **Signed-out visitor taps "Find UK universities"**: `/university-finder` needs a sign-in. Check in the browser that it ends on the login page, not "Page not found" (QA #8 saw this for `/dashboard` on the live site).
3. **Countries the cost calculator doesn't cover** (it is UK-only today): no cost band linking to a calculator that can't answer. Test in Task 4.
4. **390 px**: the destination hero's overlapping circle photo must not overflow or cover the headline. Checked in Task 6.
5. **Placeholder leak**: a `[` or `]` anywhere on a destination or About page means copy is unfinished. Test in Tasks 2 and 4.

---

### Task 1: Mentor claim fix (first, its own commit)

Our mentors did not all study abroad, so the claim goes everywhere.

**Files:**
- Modify: `src/features/content/components/home-hero.tsx`: "mentors who have done it before" → "mentors who know international admissions".
- Modify: `src/features/content/components/home-mentors.tsx`: card text → "Mentors with real experience of international admissions, so the advice is practical and current."
- Modify: `docs/design/screens/A-Home.dc.html` and `docs/design/screens/Public-About.dc.html` with the same changes (About: "Our mentors have studied abroad themselves" → "Our mentors have real experience of international admissions").
- Test: `home-sections.test.tsx` asserts the new copy and that no home section says "studied abroad", "done it before" or "been there".

- [ ] Step 1: Search the repo for "studied abroad", "done it before", "been there" and report every hit to the developer.
- [ ] Step 2: Test → FAIL → edit → PASS.
- [ ] Step 3: Commit `Copy: mentors have international admissions experience, not necessarily study abroad`.

### Task 2: About us page

**Files:**
- Modify: `src/app/(public)/about/page.tsx` (thin: metadata + sections)
- Create: `src/features/content/components/about-sections.tsx` (hero, vision/mission band, why we exist, what we do, values, who we are, where we're going, call to action)
- Test: `src/features/content/components/about-sections.test.tsx`

Copy from `Public-About.dc.html` as written, with two changes: "who we are" says "Our mentors have real experience of international admissions", and the "Where we're going / Next" card drops live sessions ("More destinations, languages and tests."). No names, numbers or claims that aren't in the mockup. Sections in mockup order. H1 "We're building the path to studying abroad that we wish we'd had." Arch photo `aa-gradGroup.jpg` with the gold outline. Navy vision/mission band. Photo shapes as in the mockup (`32px 32px 999px 32px`, `32px 999px 32px 32px`). Final CTA: "Start your plan, free" (join link) and "Contact us" → `/contact`. Metadata description updated to match the new intro.

- [ ] Step 1: Tests: one `h1`; the four value cards and four "What we do" cards render; join button follows sign-up status (mock `getJoinLink`); no `href="#"`; no `[` or `]`; no "studied abroad" or "live" sessions.
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS, lint, typecheck.
- [ ] Step 5: Commit `Redesign: About us page to match Public-About`.

### Task 3: Background video for any section

**Files:**
- Modify: `src/features/content/components/hero-video.tsx` → `background-video.tsx`, exporting `BackgroundVideo({ src, poster, label })`. `label` names the pause button ("Pause background video" stays the default). Same reduced-motion and pause behaviour.
- Modify: `home-hero.tsx` import only.
- Test: rename and extend `hero-video.test.tsx`.

- [ ] Steps: test → FAIL → implement → PASS → commit `Redesign: reusable background video`.

### Task 4: Destination content and page

**Files:**
- Create: `src/features/content/constants/destinations.ts`
- Create: `src/features/content/components/destination-sections.tsx` (hero with arch photo and overlapping circle photo, life band, key facts row, route steps, cost band, other destinations)
- Create: `src/app/(public)/study-in/[country]/page.tsx` (thin: `generateStaticParams`, `dynamicParams = false`, `generateMetadata`, sections)
- Test: `src/features/content/components/destination-sections.test.tsx`, `src/features/content/constants/destinations.test.ts`

**Interface:**

```ts
type DestinationSlug = "uk" | "usa" | "canada" | "australia" | "europe";
type Destination = {
  slug: DestinationSlug;
  name: string;            // "the UK"
  title: string;           // "Study in the UK"
  intro: string;
  heroImage: { src: string; alt: string };
  lifeBand: { eyebrow: string; line: string; video?: { src: string; poster: string }; image?: { src: string; alt: string } };
  facts: readonly { label: string; value: string; note: string }[];   // final copy, no placeholders
  goodToKnow?: readonly { title: string; text: string }[];             // 4 items, shown after the key facts row
  steps: readonly { title: string; text: string }[];                  // per country, from the content file
  costCalculator: boolean; // true only where the calculator has data (UK today)
};
export const DESTINATIONS: Record<DestinationSlug, Destination>;
export function getDestination(slug: string): Destination | null;
```

Content: all five countries copied exactly from `docs/design/destinations-content.md`. "Good to know" sits after the key facts row (2x2 on wide screens), with the line "Visa rules and fees change. We check the latest rules with you before you apply." under it on every page. Life band: the UK uses the London video (`BackgroundVideo`); the other four use their postcard photo as a still image under the same overlay.

Links: "Find {name} universities" → `/university-finder` (it can't pre-filter by country from a link; adding that is backend work, so not here). "Talk to a {name} expert" → `/contact`. The mockup's "Read the UK Student visa guide" link points to a guide only the database knows, so it becomes "Read our guides →" `/guides`. Cost band only where `costCalculator` is true. Breadcrumb "Home / Study in the UK" (no Destinations index page exists).

- [ ] Step 1: Tests: `getDestination("uk")` returns the UK; `getDestination("france")` is `null`; `generateStaticParams` gives the five slugs; each page shows its content-file facts, four "Good to know" items and the rules-change line; only the UK has a cost-calculator link; no destination page contains a `[` or `]` placeholder; no `href="#"`; no text from `destinations-sources.md` (no "gov", "checked" or source URLs).
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS, lint, typecheck.
- [ ] Step 5: Commit `Redesign: Study-in destination pages (template plus five countries)`.

### Task 5: Link the postcards, sitemap

**Files:**
- Modify: `home-destinations.tsx` (each postcard becomes a link to its `/study-in/...` page; the arrow from the mockup comes back)
- Modify: `src/app/sitemap.ts` (add the five static paths to `PUBLIC_PATHS` only; the database part stays as is)
- Test: update `home-sections.test.tsx` (five postcard links, no `#`)

- [ ] Steps: test → FAIL → implement → PASS → commit `Redesign: home postcards link to destination pages`.

### Task 6: Check in the running app

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` (report counts).
- [ ] `/about` and all five `/study-in/...` pages at 390 and 1440 px: no sideways scroll, no `[` or `]` on the page, targets ≥ 44 px, images load, the UK video pauses and respects reduced motion, `/study-in/france` is a 404, signed-out "Find universities" ends on the login page.
- [ ] Commit fixes; summarise what was checked. No push.

## Decisions (settled 2026-12-03)

1. **About copy:** mockup copy, with the mentor line changed and live sessions removed from "Next" (Task 2).
2. **Countries:** all five pages, with final copy from `destinations-content.md`; no placeholders.
3. **Header:** unchanged from batch 1; no Destinations link.
4. **Mentor claim:** removed everywhere first (Task 1).
