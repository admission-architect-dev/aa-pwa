# Frontend redesign: foundation and home page — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the app with the approved brand (navy, gold, Plus Jakarta Sans, arch shape), add the shared UI kit, rebuild the public header and footer, and rebuild the home page to match `docs/design/screens/A-Home.dc.html`.

**Architecture:** Keep the existing Tailwind token *names* (`brand`, `accent`, `ink`, `canvas`, `surface`, `line`, …) and change their *values*, so the ~1,000 existing class usages across portal, admin, mentor and partner pages pick up the new palette with no per-page edits. Add a few new tokens for colours the old set lacks. Home sections are Server Components in `src/features/content/components/`; the route file stays thin. The only new Client Component is the hero video (the mobile menu is already one).

**Tech Stack:** Next.js 16.4 App Router, React 19.3, Tailwind 4.3 (`@theme` in `globals.css`), `next/image`, `lucide-react` (already installed), Vitest with `renderToStaticMarkup`. No new packages.

**Spec:** `docs/design/README.md`, `docs/design/screens/Main.dc.html`, `docs/design/screens/A-Home.dc.html`, `Claude Code prompts/PROMPT-01-start-frontend.md`.

## Global Constraints

- Look, layout and copy only. No edits under `src/features/*/server`, `src/lib`, server actions, route handlers, models, auth or payments.
- Keep every behaviour: `getJoinLink()` decides "Get started" vs "Join the waitlist"; the waitlist section still shows when sign-up is closed; free-tool cards still appear only when their content is live (R95); the mobile Menu button stays (R98, QA pass 2).
- Footer keeps Terms, Privacy and Cookies links on every public page (SRD 5.4).
- Mobile first; works at 390 px with no sideways scroll; touch targets ≥ 44 px; text contrast ≥ 4.5:1; status always has a word, never colour alone.
- Compass Gold `#CFA96E` is never text on white; gold text on white uses Deep Gold `#8A6A2F`.
- `[PRICE]`, `[Name]`, `[University]`, FAQ `[…]` answers and other bracketed placeholders stay visible as written. No invented prices, numbers or testimonials.
- Hero video: `muted loop playsInline`, poster image, does not play under `prefers-reduced-motion: reduce`, and has a visible pause/play button (WCAG 2.2.2, moving content over 5 s).
- First commit includes `docs/design/`. Never commit to `main`; no push or PR until the developer says so.

## Review Focus

1. **Sign-up closed** (`STUDENT_SIGN_UP` off): every "Start your plan" button must point to `/#waitlist` with the label "Join the waitlist", and the waitlist section must render. Test in Task 5.
2. **Reduced motion**: the video must not autoplay and the poster must show. Test in Task 4 and in the browser in Task 6.
3. **390 px width**: the header (logo + Menu + join button) must not overflow; long headings wrap. Checked in Task 6.
4. **Existing pages after the token change**: portal, admin and auth pages stay readable (focus ring visible, `text-brand-strong` ≥ 4.5:1 on white and on `brand-soft`). Spot-checked in Task 6.
5. **Database unreachable**: the free-tools row still renders the AI assistant card (the existing fallback). Kept by leaving `HomeFreeTools` logic unchanged.

---

### Task 1: Design tokens

**Files:**
- Modify: `src/app/globals.css` (`@theme` block, focus outline)
- Modify: `src/app/layout.tsx` (`viewport.themeColor` only)

New values (existing names keep working):

| Token | Old | New |
|---|---|---|
| `--color-ink` | #172b3a | #0F2238 |
| `--color-ink-muted` | #4f6474 | #4A5D70 |
| `--color-canvas` | #f6f8fa | #F4F7FA (Mist) |
| `--color-line` | #d8e1e8 | #E3EAF1 |
| `--color-line-strong` | #b9c7d2 | #B9C7D4 |
| `--color-brand` | #087e8b | #0F3152 (Architect Navy) |
| `--color-brand-strong` | #06636d | #0B2540 (Deep Navy) |
| `--color-brand-soft` | #e3f2f3 | #EAF1F8 |
| `--color-accent` | #e0a526 | #CFA96E (Compass Gold) |
| `--color-accent-soft` | #fbf1db | #FBF5EA |
| `--color-success` / `-warning` / `-danger` | | #1C6B3F / #8A5A00 / #A8231A |

Add: `--color-link: #1D5687` (Blueprint Blue), `--color-gold-ink: #8A6A2F` (Deep Gold), `--color-success-soft: #E3F3EA`, `--color-warning-soft: #FBF0DC`, `--color-neutral: #33475B`, `--color-neutral-soft: #EEF2F6`, `--color-field-line: #C9D4DF`, `--color-on-navy-muted: #C9D6E3`; `--radius-control: 0.75rem` (12 px), `--radius-card: 1.25rem` (20 px, was 12 px), a `.rounded-arch` utility (`999px 999px 32px 32px`); `--container-content: 75rem` (1200 px, as in the mockup). Focus outline uses `--color-link`. `themeColor` → `#0F3152`.

- [ ] Step 1: Write `src/app/globals.test.ts`: reads `globals.css`, asserts each new value is present and `#087e8b` is gone.
- [ ] Step 2: `pnpm test src/app/globals.test.ts` → FAIL.
- [ ] Step 3: Edit the tokens.
- [ ] Step 4: Test → PASS; `pnpm typecheck`.
- [ ] Step 5: Commit with `docs/design/` and this plan: `Redesign: brand tokens (navy, gold) and design reference`.

### Task 2: Shared UI kit (`src/components/ui`)

**Files:**
- Modify: `src/components/ui/button.tsx`
- Create: `src/components/ui/card.tsx`, `status-pill.tsx`, `section-header.tsx`, `arch-image.tsx`
- Modify (restyle only): `src/components/forms/field-styles.ts`, `text-field.tsx`, `select-field.tsx`, `textarea-field.tsx`
- Create: `src/components/ui/fields.ts` (re-exports the three existing labelled fields so `ui` is the one import place; no duplicate components)
- Test: `src/components/ui/ui.test.tsx`

**Interfaces (produces):**
- `buttonClassName({ variant?: "primary" | "secondary" | "ghost" | "gold" | "inverse" | "outline-inverse"; size?: "md" | "lg" }): string`. `md` becomes `min-h-11` (44 px, was 40 px); `lg` is 52 px; radius `rounded-control`. `gold` = gold background, navy text (for navy panels); `inverse` = white background, navy text; `outline-inverse` = white text, translucent white border.
- `Button`: same signature as today.
- `Card({ tone?: "default" | "navy" | "gold" | "mist"; as?: "div" | "li" | "article"; className?; children })`.
- `StatusPill({ tone: "success" | "warning" | "danger" | "neutral"; children })`: a leading symbol (✓ ◷ ! •) marked `aria-hidden`, plus the visible word.
- `SectionHeader({ id: string; eyebrow: string; title: string; as?: "h1" | "h2"; intro?: string; tone?: "light" | "dark"; action?: ReactNode })`: eyebrow `text-gold-ink` on light, `text-accent` on dark.
- `ArchImage({ src; alt; sizes; priority?; className?; objectPosition?; outline?: boolean })`: `next/image` with `fill` inside an arch-shaped wrapper; `outline` adds the offset gold arch border from the mockup.

- [ ] Step 1: Tests: `buttonClassName()` contains `min-h-11`; each `StatusPill` tone renders its word and an `aria-hidden` symbol; `SectionHeader` renders the eyebrow and an `h2` with the given `id`; `ArchImage` output contains `rounded-arch` and the `alt`; `TextField` still links `aria-describedby` to hint and error ids (guards existing behaviour).
- [ ] Step 2: Run → FAIL. Step 3: implement. Step 4: tests, `pnpm lint`, `pnpm typecheck` → PASS.
- [ ] Step 5: Commit `Redesign: shared UI kit`.

### Task 3: Public header and compact footer

**Files:**
- Modify: `src/components/layout/brand-mark.tsx` (logo emblem image + "THE ADMISSION ARCHITECT")
- Modify: `src/components/layout/public-header.tsx`, `src/components/navigation/public-nav.tsx` (restyle; from `lg`: logo · nav · Log in + join button in one row; below `lg`: logo + Menu button + join button, the menu opens the list)
- Modify: `src/components/layout/public-footer.tsx`
- Create: `src/config/contact.ts`: `CONTACT = { email, phone: "+92 319 1015697", phoneHref: "tel:+923191015697", whatsappHref: "https://wa.me/923191015697", socials: [{ label, href }] }` with the four URLs from the README.
- Modify: `src/constants/navigation.ts`: add `FOOTER_NAV` (Services / Resources / Company groups). `PUBLIC_NAV` and `LEGAL_NAV` change only as decided in "Decisions needed".
- Copy: `docs/design/assets/logo-emblem.png`, `logo-full.png` → `public/images/brand/`
- Test: `src/components/layout/public-footer.test.tsx`

Footer (Deep Navy): brand block (logo, "Building futures, together.", email, phone, WhatsApp, 4 social icon links, each ≥ 44 px with an `aria-label` and `target="_blank" rel="noopener noreferrer"`), three link columns, and a bottom bar with the © line and legal links. No destinations column.

- [ ] Step 1: Footer test: the 4 social hrefs exactly, `tel:+923191015697`, `https://wa.me/923191015697`, `mailto:info@theadmissionarchitect.com`, links to `/terms`, `/privacy`, `/privacy#cookies`, no "Destinations" heading, and no `href="#"`.
- [ ] Step 2: FAIL. Step 3: implement. Step 4: tests, lint, typecheck → PASS.
- [ ] Step 5: Commit `Redesign: public header and compact footer`.

### Task 4: Media and hero video

**Files:**
- Copy photos `docs/design/assets/aa-*.jpg` → `public/images/`; `aa-hero-reel.mp4`, `aa-london-reel.mp4` → `public/videos/` (1.7 MB and 1.1 MB: the 540p mockup files. The README says to swap in compressed 1080p files before launch; that is a follow-up, not part of this task).
- Create: `src/features/content/components/hero-video.tsx` (`"use client"`)
- Test: `src/features/content/components/hero-video.test.tsx`

**Interface:** `HeroVideo({ src: string; poster: string })`. Renders `<video muted loop playsInline preload="metadata" poster aria-hidden>` **without** `autoPlay`. On mount, if `matchMedia("(prefers-reduced-motion: reduce)")` doesn't match, it calls `play()` and swallows errors. A visible 44 px button ("Pause background video" / "Play background video", `aria-pressed`) toggles playback. If reduced motion is switched on later, the video pauses.

- [ ] Step 1: Test the static markup: no `autoplay` attribute; has `muted`, `loop`, `playsinline`, `poster` and the pause-button label.
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS.
- [ ] Step 5: Commit `Redesign: hero video with reduced-motion and pause control; site photos`.

### Task 5: Home page

**Files:**
- Modify: `src/app/(public)/page.tsx` (composition only)
- Modify (restyle; data logic untouched): `src/features/content/components/home-hero.tsx`, `home-call-to-action.tsx`, `home-free-tools.tsx`, `src/features/leads/components/home-waitlist.tsx`
- Create in `src/features/content/components/`: `home-made-for-you.tsx`, `home-destinations.tsx`, `home-how-it-works.tsx`, `home-tools.tsx`, `home-mentors.tsx`, `home-services.tsx`, `home-faq.tsx`
- Delete: `home-capabilities.tsx` (replaced by `home-tools.tsx`; see decision 3)
- Test: `src/features/content/components/home-sections.test.tsx`

Section order, as in the mockup:
1. Hero: video, gold "Building futures, together." chip, H1 "Your study-abroad plan, built with experts.", two buttons, and two decorative floating cards marked `aria-hidden`.
2. Made for you: arch photo `aa-heroW.jpg` and an avatar row (`aa-heroM.jpg` uses `object-position: 72% 35%`).
3. Destinations: 5 postcards.
4. How it works: 3 steps with `aa-study.jpg`.
5. Tools: the navy finder card plus 4 cards, then the existing live-gated "Try it free, no account needed" cards.
6. Mentors: two photo cards and the quote card with `[A real student or mentor quote…]`, `[Name]`, `[Course, University, Country]`.
7. Services: two cards with `[PRICE]`.
8. FAQ: native `<details>`, bracketed answers kept.
9. Waitlist: only when sign-up is closed.
10. Final CTA: navy band with `aa-grad.jpg`.
11. Footer.

Buttons: "Start your plan, free" → `join.href`; when sign-up is closed it shows `join.label` ("Join the waitlist"). "Book a free call" → `/contact`. Only the hero poster gets `priority`; every photo has `sizes`.

- [ ] Step 1: Tests (each section rendered with `renderToStaticMarkup`): hero H1 text; `[PRICE]` appears twice in Services; FAQ has 5 `<details>`; with `getJoinLink` mocked closed, the hero and CTA link to `/#waitlist` with "Join the waitlist", and with it open they link to `/register`; exactly one `h1` across the sections.
- [ ] Step 2: FAIL. Step 3: implement section by section. Step 4: PASS, lint, typecheck.
- [ ] Step 5: Commit `Redesign: home page sections to match A-Home`.

### Task 6: Verify in the running app

- [ ] Step 1: `pnpm lint`, `pnpm typecheck`, `pnpm test` → all pass (report the counts).
- [ ] Step 2: `pnpm dev`; open `/` in the browser pane at 390×844 and 1440×900. Check: no horizontal scroll (`scrollWidth <= innerWidth`); the header fits; Menu opens and closes; the video plays and pauses; only the poster shows under emulated reduced motion; no image 404s; no console errors; every `a, button, summary` is ≥ 44 px tall; eyebrow, muted and on-navy text meet contrast.
- [ ] Step 3: Spot-check `/login`, `/about`, `/dashboard` (signed out: existing behaviour) and one admin page for readability after the token change.
- [ ] Step 4: Fix anything found, re-run Step 1, commit `Redesign: fixes from 390/1440 check`.
- [ ] Step 5: Summarise what was checked. No push, no PR.

## Decisions needed before coding

1. **Header nav.** The mockup's nav reads Destinations · Services · Internships · Test prep · Guides, but the first four have no public page today. Default: keep today's working links, trimmed to five for one desktop row (Guides, Cost calculator, Free IELTS test, AI assistant, About; Contact moves to the footer).
2. **Destination postcards.** `/study-in/[country]` doesn't exist yet (its mockup comes in a later task). Default: show the postcards as non-clickable images now and make them links when those pages exist. That avoids dead links.
3. **Feature list.** The mockup's "Tools" section shows 5 tools; today's home lists 9 modules (owner request R95, "home describes the full product"). Default: use the mockup's 5 cards and keep the live-gated free-tool cards under them. Career test, mock tests, AI tutor, mentorship and services are then covered only by How it works and Mentors.
4. **Footer links with no page yet** (Signature Admissions, Architect Programme, IELTS preparation, Verify a certificate, Become a partner, Become a mentor, Refunds, Safeguarding, Accessibility). Default: link only pages that exist (Guides, Cost calculator, About, Contact, Terms, Privacy, Cookies, `/services` for signed-in students) and leave the rest out until their pages exist. No `#` links.
5. **© line.** The README shows `[Registered company name and number] · [City, Country]`, but `src/config/legal.ts` already has the owner's 24 Nov decision ("Admission Architect", "Lahore, Pakistan"). Default: use the config values.
