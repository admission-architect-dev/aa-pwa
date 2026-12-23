# Admission Architect frontend design (approved direction A, Dec 2026)

This folder is the design reference for the frontend rebuild. It is reference only: do not import these files into the app.

- `screens/` holds one mockup per screen (`*.dc.html`). Each is plain HTML with inline styles. Read them for layout, spacing, copy and components. Ignore the `<x-dc>`, `<helmet>` and `DCLogic` wrapper: that is the design tool's format, not app code.
- `assets/` holds the logo, photos and videos the screens use.
- The live design canvas (owner only): https://claude.ai/artifact/41disRUFGhVZFpoCySVSYJ

## Screens

| File | Screen | App route (existing) |
|---|---|---|
| `Main.dc.html` | Brand foundation: colours, type, buttons, status labels | n/a |
| `A-Home.dc.html` | Home page (video hero, destinations, how it works, tools, mentors, services, FAQ, CTA, footer) | `/` |
| `Public-Destination.dc.html` | "Study in the UK" destination page, template for every country | new: `/study-in/[country]` |
| `Public-About.dc.html` | About us ("we" voice, no names) | `/about` |
| `Public-Login.dc.html` | Log in | `/login` |
| `A-Dashboard.dc.html` | Student dashboard (desktop) | `/dashboard` |
| `A-Phone.dc.html` | Student dashboard on a phone, with bottom tab bar | `/dashboard` (mobile) |
| `Student-Applications.dc.html` | Applications tracker | `/command-center` |
| `Student-Documents.dc.html` | Document vault | `/documents` |
| `Student-Finder.dc.html` | University finder results | `/university-finder` |
| `Student-Assistant.dc.html` | AI assistant chat | `/ai-assistant` |
| `Student-Internship.dc.html` | Enrolled internship | `/internships/enrolments/[id]` |
| `Mentor-Dashboard.dc.html` | Mentor dashboard | `/mentor/dashboard` |
| `Mentor-Availability.dc.html` | Mentor availability | `/mentor/availability` |
| `Partner-Programme.dc.html` | Partner programme: applicants, safeguarding, reviews | `/partner/programmes/[id]` |
| `Admin-Dashboard.dc.html` | Admin dashboard with grouped sidebar | `/admin/dashboard` |
| `Admin-Users.dc.html` | Admin users table | `/admin/users` |

Pages without a mockup reuse these patterns: the same portal shell, cards, tables, status pills, forms and empty states.

## Design tokens (replace the placeholder teal in `src/app/globals.css`)

| Token | Value | Use |
|---|---|---|
| Architect Navy | `#0F3152` | headings, primary buttons, portal sidebars |
| Deep Navy | `#0B2540` | footer, admin sidebar |
| Blueprint Blue | `#1D5687` | links, focus ring, progress |
| Compass Gold | `#CFA96E` | accents, highlight buttons on navy, never as text on white |
| Deep Gold | `#8A6A2F` | gold text on white (eyebrow labels) |
| Ink | `#0F2238` | body text |
| Muted ink | `#4A5D70` | secondary text |
| Mist | `#F4F7FA` | app background, alternating sections |
| Line | `#E3EAF1` | card borders |
| Success | text `#1C6B3F` on `#E3F3EA` | approved, submitted |
| Warning | text `#8A5A00` on `#FBF0DC` | in review, pending |
| Danger | text `#A8231A` on `#FDECEA` | missing, overdue |

- Font: Plus Jakarta Sans (already set up through `next/font`), weights 400 to 800. Headings 800 with slight negative letter spacing.
- Radius: buttons and inputs 10 to 14 px, cards 18 to 24 px, pills 999 px.
- Signature shape: the arch from the logo, `border-radius: 999px 999px 32px 32px`, used for hero photos.
- Touch targets at least 44 px. Text contrast at least 4.5:1. Status is never colour alone: always a word.

## Media

- All photos and videos are from Pexels (free licence). Footer credit line not required but fine.
- The videos here are light 540p mockup versions. For production use the 1080p files, compressed (H.264, no audio, under ~4 MB each), with a poster image, `autoplay muted loop playsinline`, and paused when the visitor prefers reduced motion.
  - Hero reel = clips 7683402 (students outside campus), 13952192 (campus drone at sunset), 7945188 (graduation) from pexels.com/video/<id>.
  - London band = clip 6099374.
- The general photo in a small circle (`aa-heroM.jpg`) needs `object-position: 72% 35%` so the person is centred.

### Photos added in December 2026

In `public/images`, from pexels.com/photo/<id>. No metadata; at most 200 KB each, or 60 KB for circles and `aa-mentor-call.jpg`. Each large photo is used in one place only (`src/app/public-photos.test.tsx` checks this). Draft countries keep the general photos (`aa-study.jpg`, `aa-heroM.jpg`) until they have their own.

| File | Pexels ID | Where | object-position |
|---|---|---|---|
| `aa-fr.jpg` | 32392380 | Study in France, main photo | 50% 50% |
| `aa-fi.jpg` | 8285469 | Study in Finland, main photo | 60% 60% |
| `aa-circle-uk.jpg` | 6084306 | UK, circle | 88% 30% |
| `aa-circle-us.jpg` | 33265585 | USA, circle | 50% 0% |
| `aa-circle-ca.jpg` | 3808849 | Canada, circle | 45% 25% |
| `aa-circle-au.jpg` | 7683874 | Australia, circle | 55% 15% |
| `aa-circle-eu.jpg` | 7973096 | Europe, circle | 40% 30% |
| `aa-circle-fr.jpg` | 37648147 | France, circle | 60% 25% |
| `aa-circle-fi.jpg` | 21006300 | Finland, circle | 50% 25% |
| `aa-band-us.jpg` | 7972970 | USA, wide band (campus) | 50% 52% |
| `aa-band-ca.jpg` | 11851451 | Canada, wide band (Toronto) | 50% 45% |
| `aa-band-au.jpg` | 38233799 | Australia, wide band (Melbourne) | 50% 55% |
| `aa-band-eu.jpg` | 40234516 | Europe, wide band (Amsterdam) | 50% 55% |
| `aa-band-fr.jpg` | 1850619 | France, wide band (Paris) | 50% 50% |
| `aa-band-fi.jpg` | 19337103 | Finland, wide band (Helsinki harbour) | 50% 70% |
| `aa-plan-together.jpg` | 15598638 | Home: How it works | 50% 40% |
| `aa-mentor-call.jpg` | 7688183 | Home: Mentor call (tiny picture) | 50% 20% |
| `aa-study-laptop.jpg` | 9159064 | About: Why we exist | 50% 40% |
| `aa-team.jpg` | 7581111 | About: Who we are (stock photo, not our team) | 40% 40% |
| `aa-internship.jpg` | 5212657 | Virtual internships, main photo | 50% 60% |

## Footer content (approved)

- Brand block: logo, "Building futures, together.", info@theadmissionarchitect.com, +92 339 7114725, WhatsApp link (wa.me/923397114725).
- Socials: Instagram https://www.instagram.com/theadmissionarchitect/ · LinkedIn https://www.linkedin.com/company/the-admission-architect/ · Facebook https://www.facebook.com/TheAdmissionArchitect/ · TikTok https://www.tiktok.com/@theadmissionarchitect
- Columns: Services, Resources, Company (no destinations list).
- Bottom bar: © line with [Registered company name and number] · [City, Country]; Privacy, Terms, Refunds, Cookies, Safeguarding, Accessibility.

## Content placeholders still to fill

[PRICE] for both packages, the testimonial quote, FAQ answers, [University name] samples, company registration line, city.

## Behaviour already decided (keep when restyling)

- AI answers show a label: "From our guide: …" or "General answer, not from our guides".
- Students never see fee sources or "fee checked" dates.
- Under-18 applicants show an "Under 18" label and hidden contact details on partner screens.
- Times are shown in Pakistan time.
