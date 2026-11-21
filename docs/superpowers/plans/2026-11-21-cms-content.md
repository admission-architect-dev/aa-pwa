# CMS Guides and Insights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the content team write, publish, correct and roll back public Guides and Insights safely (CMS-01, revision history from CMS-03).

**Architecture:** `src/features/content` holds schemas, models, services, one reviewed Markdown renderer, and UI. Each article keeps a working `draft` and a separate `live` copy, so edits never reach the public until published; every save and publish adds an immutable revision. Editors work in a new `(studio)` route group at `/studio`.

**Tech Stack:** Next.js 16 (Cache Components), TypeScript, Zod 4, Mongoose 9, `react-markdown` 10.1.0, `remark-gfm` 4.0.1, Vitest with `mongodb-memory-server`.

**Spec:** `docs/BACKEND_SRD.md` section 4.16, plus decisions below. Earlier reference code (adapt, don't copy blindly): `TAA Backend/src/features/content`.

## Global Constraints

- Article fields: title, slug, summary, sanitised body, country tags, SEO fields, author, review date. Slugs are unique.
- Pasted `<script>` must never run or appear. No scripts; iframes only from approved video domains.
- All revisions are kept; rollback is available.
- Only one reviewed component renders article bodies, and it doesn't use `dangerouslySetInnerHTML`.
- Business timers use `deps.clock`. Collections: `articles`, `articleRevisions`. Brand: Admission Architect only.
- **Never invent visa, tuition or job facts.** Tests use fake content; nothing is seeded.
- New packages need a SkillSpector scan first; pin exact versions.

## Decisions (grilling, 2026-11-21)

1. This branch ships CMS-01, revision history with rollback, SEO metadata and sitemap. Scheduled publishing and CMS-02 (knowledge base) come later.
2. Editors write Markdown with a formatting toolbar and live preview. Raw HTML is never rendered.
3. Content Editors, Admins and Super Admins can publish (`content:manage`); every change is audited and reversible.
4. A separate Content Studio at `/studio` for those three roles keeps Content Editors out of the admin console (closes R19).
5. Content Editors must use an authenticator code. The 30-minute idle sign-out stays Admin and Super Admin only, so writers don't lose work.
6. Text plus YouTube embeds through `youtube-nocookie.com`. No images yet.
7. Launch types: Guides (`/guides`) and Insights (`/insights`). "Coming soon" until something is published. A slug locks after first publish.

## Review Focus

1. Malicious Markdown: `<script>`, `<iframe>`, `javascript:` and `data:` links, images, and look-alike YouTube URLs must not run or embed.
2. Draft text and unpublished articles must never reach a public page, the sitemap or metadata; unpublishing removes all three.
3. Two editors with the same article open: the second save gets a conflict, and neither loses work silently.
4. Slugs: duplicates (including simultaneous creates), uppercase, path tricks, and changing a slug after first publish are refused.
5. Rollback with a revision from another article: 404. Rollback restores the draft and never changes the live page until publish.

---

### Task 1: Content Editor access

**Files:**
- Create: `src/app/(studio)/layout.tsx`
- Modify: `src/lib/permissions/roles.ts`, `src/lib/auth/session-policy.ts`, `src/constants/navigation.ts`
- Test: `src/lib/auth/session-policy.test.ts`, `src/lib/permissions/roles.test.ts`

**Interfaces:**
- Produces: `MFA_REQUIRED_ROLES` includes `content_editor`; `IDLE_LIMIT_ROLES` (`admin`, `super_admin`); `homePathFor("content_editor") === "/studio"`; `STUDIO_NAV`.

- [ ] **Step 1: Write failing tests:** editor needs MFA; editor isn't signed out after 31 idle minutes; Admin still is; editor's home is `/studio`.
- [ ] **Step 2: Run `pnpm vitest run src/lib/auth src/lib/permissions`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Studio layout allows the three roles through `SignedInArea`.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `CMS-01: Content Studio access and two-step login for editors`.

### Task 2: Articles and revisions

**Files:**
- Create: `src/features/content/constants/article.constants.ts`, `schemas/article.schema.ts`, `types/article.types.ts`, `server/article.model.ts`, `server/article-admin.ts`, `server/actions.ts`
- Test: `src/features/content/schemas/article.schema.test.ts`, `tests/integration/content.test.ts`

**Interfaces:**
- Produces: `ArticleModel`, `ArticleRevisionModel`; `createArticleDefinition`, `saveArticleDefinition`, `publishArticleDefinition`, `unpublishArticleDefinition`, `rollbackArticleDefinition`; `saveArticleSchema`.

- [ ] **Step 1: Write failing tests:** 401 and 403; Review Focus 2 to 5; each save and publish adds a revision; revisions can't be changed; every publish is audited.
- [ ] **Step 2: Run `pnpm vitest run tests/integration/content.test.ts src/features/content`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Limits: title 120, summary 300, body 100,000 characters, SEO title 70, SEO description 160. Slug `^[a-z0-9]+(?:-[a-z0-9]+)*$`, max 100. Save and publish use the `updatedAt` conflict token inside transactions.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `CMS-01/03: articles, publishing and revision history`.

### Task 3: Safe article renderer

**Files:**
- Create: `src/features/content/components/article-body.tsx`, `utils/youtube.ts`
- Modify: `package.json`, `pnpm-lock.yaml`, `next.config.ts`
- Test: `src/features/content/components/article-body.test.tsx`, `utils/youtube.test.ts`

**Interfaces:**
- Produces: `<ArticleBody markdown={string} />`; `youtubeVideoId(href): string | null`.

- [ ] **Step 1: Scan** `react-markdown@10.1.0` and `remark-gfm@4.0.1` with SkillSpector, review HIGH and CRITICAL findings, then install exact versions.
- [ ] **Step 2: Write failing tests** for Review Focus 1, headings starting below the page `h1`, and external links getting `rel="noopener noreferrer"`.
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.** `skipHtml`, images disallowed, only `http`, `https` and `mailto` links. Add only `https://www.youtube-nocookie.com` to CSP `frame-src`.
- [ ] **Step 5: Run them, then commit** `CMS-01: safe Markdown rendering and YouTube embeds`.

### Task 4: Public pages and SEO

**Files:**
- Create: `src/features/content/server/content-queries.ts`, `components/article-list.tsx`, `components/article-page.tsx`, `src/app/(public)/guides/[slug]/page.tsx`, `src/app/(public)/insights/[slug]/page.tsx`, `src/app/sitemap.ts`, `src/app/robots.ts`
- Modify: `src/app/(public)/guides/page.tsx`, `src/app/(public)/insights/page.tsx`
- Test: `tests/integration/content.test.ts`

**Interfaces:**
- Produces: `listPublishedArticles(type)`, `getPublishedArticle(type, slug)`; `ARTICLES_CACHE_TAG`.

- [ ] **Step 1: Write failing tests:** queries return only `live` content; a guide slug under `/insights` is absent; unpublished articles vanish.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** with `use cache` and a tag refreshed on publish, unpublish and rollback. Add canonical URLs, Open Graph, `Article` JSON-LD with escaped output, and "coming soon" states. Sitemap and robots use `APP_URL`; signed-in areas are disallowed.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `CMS-01: public guides, insights and SEO`.

### Task 5: Content Studio

**Files:**
- Create: `src/features/content/components/article-editor.tsx`, `article-table.tsx`, `src/app/(studio)/studio/page.tsx`, `src/app/(studio)/studio/new/page.tsx`, `src/app/(studio)/studio/[id]/page.tsx`
- Modify: `src/app/(admin)/admin/content/page.tsx`

- [ ] **Step 1: Build** the list, editor with toolbar and preview (using `ArticleBody`), publish and unpublish confirmations, revision list and rollback, and an unsaved-changes warning. The Admin content page links to the Studio.
- [ ] **Step 2: Verify in the running app** on a throwaway database with fake text: write, preview, malicious paste, publish, edit without affecting live, conflict, rollback, unpublish, phone and desktop widths, no console errors.
- [ ] **Step 3: Update the risk register:** close R19; real articles and legal review of advice content; scheduled publish and CMS-02 deferred.
- [ ] **Step 4: Run** `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` with `APP_ENV=test`. Expected: all pass.
- [ ] **Step 5: Commit** `CMS-01: Content Studio`.
