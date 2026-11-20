# Admission Architect PWA

Next.js 16 Progressive Web App for The Admission Architect: study-abroad guidance, mock tests, AI assistant, mentor bookings and virtual internships.

## Read first

- `CLAUDE.md` — project rules for developers and AI coding assistants
- `docs/BACKEND_SRD.md` — Backend Software Requirements Document (requirement IDs, validation rules, acceptance tests)
- `docs/Admission_Architect_Frontend_Style_Guide.docx` — folder structure and coding conventions

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · MongoDB Atlas (Mongoose) · Agenda worker · Zod · pnpm

## Getting started

```bash
pnpm install
pnpm dev
```

Open http://localhost:3000.

### Database

Put the MongoDB Atlas link in `.env.local` as `MONGODB_URI`, with `/aa_dev` before the `?` so data goes to the development database. Get the link privately from the project owner; never share it in chat or code.

### Test as an Admin (development only)

Sign up in the app, then:

```bash
pnpm make-admin you@example.com                    # make the account an admin
pnpm make-admin you@example.com --role super_admin
pnpm make-admin you@example.com --reset-two-step   # set up two-step login again
pnpm make-admin you@example.com --role student     # undo
```

It signs that account out, so log in again. Admins set up two-step login on the next login. It only runs against `aa_dev`.

## Workflow

- Never commit to `main`. Branch per requirement: `feature/AUTH-01-register`.
- Commit messages start with the requirement ID.
- Open a pull request and get a review before merging.
- Secrets live in `.env.local` (never committed).
