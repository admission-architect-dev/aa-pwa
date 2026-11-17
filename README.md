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

## Workflow

- Never commit to `main`. Branch per requirement: `feature/AUTH-01-register`.
- Commit messages start with the requirement ID.
- Open a pull request and get a review before merging.
- Secrets live in `.env.local` (never committed).
