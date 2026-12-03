# Frontend redesign batch 2: About us and Study-in destination pages — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `/about` to match `docs/design/screens/Public-About.dc.html`, and add the destination pages `/study-in/[country]` to match `Public-Destination.dc.html`, then turn the home page postcards into links to them.

**Architecture:** Both are public, static, server-rendered pages: no database, no new server code. Destination content lives in one typed content file, so each country is data, not a new page. Sections reuse the batch 1 kit (`SectionHeader`, `Card`, `ArchImage`, `buttonClassName`) and the hero video component, generalised to any background reel.

**Tech Stack:** Next.js 16.4 App Router (`generateStaticParams`, `dynamicParams = false`), React 19.3, Tailwind 4.3, `next/image`, Vitest with `renderToStaticMarkup`. No new packages.

**Spec:** `docs/design/README.md`, `docs/design/screens/Public-About.dc.html`, `docs/design/screens/Public-Destination.dc.html`.

**Branch:** `feat/frontend-redesign-public-pages`, cut from `feat/frontend-redesign-foundation` (batch 1 is not merged yet, and this batch needs its UI kit). If batch 1 merges first, rebase onto `main`.

## Global Constraints

- Look, layout and copy only. No edits under `src/features/*/server`, `src/lib`, models, auth or payments. No new database reads.
- No invented facts: every figure, fee, visa rule or date not in the mockup stays a visible `[bracketed]` placeholder. Student-facing pages never show fee sources or "checked" dates.
- No admission or visa guarantees in any copy.
- Mobile first: works at 390 px with no sideways scroll; touch targets ≥ 44 px; text contrast ≥ 4.5:1.
- Join buttons use `getJoinLink()` (sign-up open: "Start your plan, free" → `/register`; closed: waitlist).
- Background video: same rules as the home hero (muted, loop, inline, poster, never plays under reduced motion, visible pause button).
- Never link to a page that doesn't exist; no `href="#"`.

## Review Focus

1. **Unknown country** (`/study-in/france`): must be a 404, not an empty template. Test in Task 3.
2. **Signed-out visitor taps "Find UK universities"**: `/university-finder` needs a sign-in. Check in the browser that it ends on the login page, not "Page not found" (QA #8 saw this for `/dashboard` on the live site).
3. **Countries the cost calculator doesn't cover** (it is UK-only today): no cost band linking to a calculator that can't answer. Test in Task 3.
4. **390 px**: the destination hero's overlapping circle photo must not overflow or cover the headline. Checked in Task 5.
5. **About page copy vs the 24 Nov "facts only" decision**: the mockup adds claims (see decision 1). Nothing ships until confirmed.

---

### Task 1: About us page

**Files:**
- Modify: `src/app/(public)/about/page.tsx` (thin: metadata + sections)
- Create: `src/features/content/components/about-sections.tsx` (hero, vision/mission band, why we exist, what we do, values, who we are, where we're going, call to action)
- Test: `src/features/content/components/about-sections.test.tsx`

Sections in mockup order. H1 "We're building the path to studying abroad that we wish we'd had." Arch photo `aa-gradGroup.jpg` with the gold outline. Navy vision/mission band. Photo shapes as in the mockup (`32px 32px 999px 32px`, `32px 999px 32px 32px`). Final CTA: "Start your plan, free" (join link) and "Contact us" → `/contact`. Metadata description updated to match the new intro.

- [ ] Step 1: Tests: one `h1`; the four value cards and four "What we do" cards render; join button follows sign-up status (mock `getJoinLink`); no `href="#"`; copy follows decision 1.
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS, lint, typecheck.
- [ ] Step 5: Commit `Redesign: About us page to match Public-About`.

### Task 2: Background video for any section

**Files:**
- Modify: `src/features/content/components/hero-video.tsx` → `background-video.tsx`, exporting `BackgroundVideo({ src, poster, label })`. `label` names the pause button ("Pause background video" stays the default). Same reduced-motion and pause behaviour.
- Modify: `home-hero.tsx` import only.
- Test: rename and extend `hero-video.test.tsx`.

- [ ] Steps: test → FAIL → implement → PASS → commit `Redesign: reusable background video`.

### Task 3: Destination content and page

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
  facts: readonly { label: string; value: string; note: string }[];   // placeholders allowed
  steps: readonly { title: string; text: string }[];
  costCalculator: boolean; // true only where the calculator has data (UK today)
};
export const DESTINATIONS: Record<DestinationSlug, Destination>;
export function getDestination(slug: string): Destination | null;
```

Links: "Find {name} universities" → `/university-finder` (it can't pre-filter by country from a link; adding that is backend work, so not here). "Talk to a {name} expert" → `/contact`. The mockup's "Read the UK Student visa guide" link points to a guide only the database knows, so it becomes "Read our guides →" `/guides`. Cost band only where `costCalculator` is true. Breadcrumb "Home / Study in the UK" (no Destinations index page exists).

- [ ] Step 1: Tests: `getDestination("uk")` returns the UK; `getDestination("france")` is `null`; `generateStaticParams` gives the five slugs; UK page shows the mockup facts and `[£ range]`; a non-UK page has no cost-calculator link; every fact value without a mockup source is bracketed; no `href="#"`.
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS, lint, typecheck.
- [ ] Step 5: Commit `Redesign: Study-in destination pages (template plus five countries)`.

### Task 4: Link the postcards, sitemap

**Files:**
- Modify: `home-destinations.tsx` (each postcard becomes a link to its `/study-in/...` page; the arrow from the mockup comes back)
- Modify: `src/app/sitemap.ts` (add the five static paths to `PUBLIC_PATHS` only; the database part stays as is)
- Test: update `home-sections.test.tsx` (five postcard links, no `#`)

- [ ] Steps: test → FAIL → implement → PASS → commit `Redesign: home postcards link to destination pages`.

### Task 5: Check in the running app

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` (report counts).
- [ ] `/about`, `/study-in/uk` and one other country at 390, 768 and 1440 px: no sideways scroll, targets ≥ 44 px, images load, video pauses and respects reduced motion, `/study-in/france` is a 404, signed-out "Find universities" ends on the login page.
- [ ] Commit fixes; summarise what was checked. No push.

## Decisions needed before coding

1. **About copy.** The current page follows the 24 Nov decision "facts only from SRD section 1". The mockup adds claims that aren't in the SRD: "years of hands-on experience in international student recruitment across the UK, Europe, North America, Australia, Asia and the Middle East", "Our mentors have studied abroad themselves", "partner organisations give students real work", "Clear prices" (prices are still `[PRICE]`), and under "Next" "Live, interactive internship sessions" (CLAUDE.md says the live lab is plan only until approved). Default: use the mockup copy as approved, except the "Next" card, which drops "live, interactive internship sessions" and reads "More destinations, languages and tests."
2. **Countries without content.** Only the UK has mockup content. Default: build all five pages from the template. The other four get the same structure with every country fact as a `[bracketed]` placeholder, a still photo band (their postcard photo, since they have no video), and no cost band. The alternative is to ship only the UK now and keep the other four postcards unlinked.
3. **Header "Destinations" link.** The mockup's nav has one. Default: leave the header as batch 1 agreed. No Destinations index page exists, so the postcards and footer carry discovery.
