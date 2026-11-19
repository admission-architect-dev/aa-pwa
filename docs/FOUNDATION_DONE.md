# FOUNDATION-01: done

Date: 19 November 2026 · Branch: `chore/FOUNDATION-01` · Plan: `docs/superpowers/plans/2026-11-19-foundation-01.md`

The empty starter is now a clean, buildable base. **No product features** are included. After this is merged, everyone runs **Fetch origin → Pull** and starts features using `docs/TEAM_SETUP_GUIDE.md` Part 4.

## What was set up

| Area | What | Where |
|---|---|---|
| Starter clean-up | Removed the duplicate home page (`src/app/page.tsx`) and the create-next-app sample files | — |
| Root shell | Root layout (font, metadata, theme colour, "Skip to main content" link), loading, error (uses `retry()` per the Next.js 16.4 docs) and not-found pages | `src/app/` |
| Design tokens | Colours, font, radius and content width as Tailwind theme tokens; visible keyboard focus; reduced-motion support. Colours are placeholders until the business supplies brand guidelines | `src/app/globals.css` |
| Shared components | Button, PageHeader, EmptyState, NavLink, BrandMark, PublicHeader, PublicFooter, AppShell (signed-in areas) | `src/components/` |
| Navigation and site config | Menus for public, student portal, admin, mentor and partner areas | `src/constants/navigation.ts`, `src/config/site.ts` |
| Route groups | Layouts for `(public)`, `(auth)`, `(portal)`, `(admin)`, `(mentor)`, `(partner)`; a titled "Coming soon" page for every route. Signed-in layouts say access is enforced in the DAL, not the layout (SRD 2.4) | `src/app/(…)/` |
| Certificate check | `/verify/[certificateId]` validates the ID and says checking isn't available yet (never shows "valid") | `src/app/(public)/verify/` |
| proxy.ts | Passes every request through. Convenience only, no auth logic (SRD 2.4) | `src/proxy.ts` |
| Environment | Zod-validated, server-only settings: everything optional in development/test (a fresh clone runs with no `.env.local`), every secret required in staging/production, errors never print values, and secret-like `NEXT_PUBLIC_` variables are refused | `src/config/env.ts`, `.env.example` |
| Tests and checks | `pnpm typecheck` (`next typegen && tsc --noEmit`) and `pnpm test` (Vitest, 8 tests for the environment rules) | `package.json`, `vitest.config.ts` |
| PWA shell | Web App Manifest at `/manifest.webmanifest` with placeholder icons. No service worker yet | `src/app/manifest.ts`, `public/icons/` |
| Repo hygiene | `.gitattributes` (LF line endings for everyone), `.env.example` allowed in git, `engines.node >= 22.20`, `AGENTS.md` (imported by `CLAUDE.md`) | root |

New packages (approved): `server-only`, `vitest` (dev). `esbuild`'s install script (pulled in by Vitest) stays blocked by pnpm; tests run without it.

## Commands that pass (no `.env.local` present)

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test        # 1 file, 8 tests
pnpm build       # 55 routes, including /manifest.webmanifest and the Proxy
```

Checked in a browser with `pnpm dev`: every route group renders its placeholder; a missing page returns 404; `/verify/<script>` shows "Page not found"; at phone width (375 px) no page scrolls sideways (menus scroll inside their bar); the skip link is present on every layout.

## Not included (next branches)

- Server base: standard error body, request IDs, the shared access check for Server Actions and Route Handlers, MongoDB connection (`sanitizeFilter`, `strictQuery`), rate limits, audit log, security headers and CSP (SRD 2.3, 2.4, 5.10). The backend developer owns the Atlas setup (`docs/DATABASE_AND_LIVE_LECTURES_PLAN.md` A4).
- Features: LEAD, CMS, COST (Phase 0), then AUTH once the library is chosen (SRD open decision #12).
- Service worker (Serwist), Web Push.
- The live lab (SRD 4.19) stays plan only.

## Things to know

- `next build` always sets `NODE_ENV=production`. Once a feature calls `getEnv()` while building, a build without secrets fails by design (production requires every secret). CI and local test builds should set `APP_ENV=test`; real staging/production builds set the real secrets.
- `next dev` only writes `AGENTS.md` when it detects an AI coding agent; it was generated with Next's own function and committed. If `next dev` changes it later, commit the change.
- In the in-app browser pane, streamed content (for example the certificate result) appears only after the page paints; that is the hidden pane, not the app.
