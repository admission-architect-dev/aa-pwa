# Team Setup Guide: Admission Architect PWA

Version 1.0 · 17 November 2026

This guide gets a team member from zero to building features with Claude Code. Part 1 is done by you (a person). Part 2 is a message you paste into Claude Code so it checks and finishes the setup for you. Part 3 lists the project skills and why each was chosen. Part 4 is the daily way of working.

---

## Part 1: One-time setup (you do this)

1. **Accept the GitHub invite** from the email sent to you (organization: `admission-architect-dev`). No GitHub account? Create one with the same email.
2. **Turn on two-factor login** on GitHub: Settings → Password and authentication.
3. **Install GitHub Desktop** (desktop.github.com), sign in, then File → Clone repository → `admission-architect-dev/aa-pwa`.
4. **Install Node.js 22.20 or later** (nodejs.org) and **pnpm** (`npm install -g pnpm`).
5. **Get Claude Code** with your own Claude account (Pro plan or higher). Use the Claude desktop app's Code tab, VS Code, or the terminal.
6. **Open the `aa-pwa` folder in Claude Code** and choose **Trust this folder** when asked. Trusting lets the project's settings and security plugins load.

---

## Part 2: Paste this into Claude Code (it finishes the setup)

Copy everything in the box and send it as your first message in Claude Code, inside the `aa-pwa` folder:

```text
Set up my machine for this project. Follow CLAUDE.md and docs/TEAM_SETUP_GUIDE.md.

1. Check versions: node (must be >= 22.20), pnpm, git. Tell me if anything is missing; do not install system software without asking.
2. Run `pnpm install`.
3. Confirm the project skills in .claude/skills/ are present and match skills-lock.json (run `npx skills list`). Do NOT add, update or remove any skill.
4. Check the Trail of Bits security plugins from .claude/settings.json are enabled. If they are not, tell me to run `/plugin` and enable them from the "trailofbits" marketplace (you cannot run slash commands yourself).
5. Install NVIDIA SkillSpector if it is missing: install `uv` (https://docs.astral.sh/uv/) after asking me, then `uv tool install git+https://github.com/NVIDIA/skillspector.git`, then `skillspector --version`.
6. Optional, for the next-dev-loop skill: install agent-browser with `npm i -g agent-browser@latest` then `agent-browser install`. Ask me first.
7. Create `.env.local` from `.env.example` if it exists. Never print or commit secrets; I will paste values myself.
8. Run `pnpm lint` and `pnpm build` and report the results.
Finish with a short checklist of what is done and what I still need to do.
```

Notes:
- The project skills are **already in the repo** (`.claude/skills/`), pinned to exact versions in `skills-lock.json`. You get them by cloning or pulling. You do not install them one by one.
- Your personal Claude account skills do not reach teammates. Anything the whole team needs goes into the repo.
- The database connection link comes from the backend developer privately (never through WhatsApp groups or the repo).

---

## Part 3: Project skills and why we chose them

All skills below were scanned with NVIDIA SkillSpector before being added. Flags raised by the scanner were checked by hand; they were false positives (for example, security skills that contain examples of dangerous code to recognise, or test tools that start a local server). Sources were preferred from official or well-known publishers.

### Planning and workflow

| Skill | Source | Use it for |
|---|---|---|
| grill-me | mattpocock/skills | Claude asks you pointed questions until a vague task is clear. Use before starting anything unclear |
| writing-plans | obra/superpowers | Writes a step-by-step plan before coding a requirement |
| executing-plans | obra/superpowers | Works through the plan with checkpoints |

### Building the PWA (frontend and Next.js)

| Skill | Source | Use it for |
|---|---|---|
| frontend-design | anthropics/skills | Distinctive, professional UI instead of generic templates |
| vercel-react-best-practices | vercel-labs/agent-skills | 69 React/Next.js performance rules (data waterfalls, bundle size, re-renders) |
| vercel-composition-patterns | vercel-labs/agent-skills | Clean, reusable component design |
| web-design-guidelines | vercel-labs/agent-skills | Accessibility and UI quality review |
| next-dev-loop | vercel/next.js (official) | After every change, checks the page actually works in the running app (needs agent-browser) |
| next-cache-components-optimizer | vercel/next.js (official) | Fast first loads with Cache Components (enabled in this project) |
| next-bundle-optimizer | vercel/next.js (official) | Finds what makes pages heavy to load |

Next.js framework knowledge itself comes from the documentation bundled with Next.js (`node_modules/next/dist/docs/`). `next dev` keeps a short block in `AGENTS.md` that points Claude to it; `CLAUDE.md` imports that file. If `AGENTS.md` changes after running `next dev`, commit it.

### Database (mainly the backend developer)

| Skill | Source | Use it for |
|---|---|---|
| mongodb-schema-design | mongodb/agent-skills (official) | Designing collections and avoiding MongoDB anti-patterns |
| mongodb-connection | mongodb/agent-skills (official) | Correct connection setup and pooling (important on the free tier) |
| mongodb-query-optimizer | mongodb/agent-skills (official) | Indexes and fast queries |
| mongodb-search-and-ai | mongodb/agent-skills (official) | Atlas Vector Search for the AI knowledge base (later phase) |

### Quality and testing

| Skill | Source | Use it for |
|---|---|---|
| test-driven-development | obra/superpowers | Write the failing test first, then the code |
| systematic-debugging | obra/superpowers | Find the real cause of a bug instead of guessing |
| webapp-testing | anthropics/skills | Testing the app in a real browser with Playwright |
| playwright-best-practices | currents-dev | Reliable end-to-end tests (selectors, fixtures, CI) |
| verification-before-completion | obra/superpowers | Forces a final check before saying "done" |

### Finishing work

| Skill | Source | Use it for |
|---|---|---|
| requesting-code-review | obra/superpowers | Prepares a clean pull request with a self-review |
| receiving-code-review | obra/superpowers | Handles review comments properly |
| finishing-a-development-branch | obra/superpowers | Final branch checklist: tests, commit message, PR |

### Security

| Tool | Source | Use it for |
|---|---|---|
| skillspector-security-gate (project skill) | this repo | Scan any new skill, plugin, MCP server or risky package before use |
| differential-review | Trail of Bits plugin | Security review of every pull request diff |
| spec-to-code-compliance | Trail of Bits plugin | Checks the code really does what the SRD requirement says |
| static-analysis | Trail of Bits plugin | Semgrep and CodeQL scans (weekly and before release) |
| supply-chain-risk-auditor | Trail of Bits plugin | Risky npm dependencies |
| insecure-defaults | Trail of Bits plugin | Settings that fail open (debug modes, default secrets, permissive access) |
| sharp-edges | Trail of Bits plugin | Dangerous configuration and API misuse in auth and config code |
| property-based-testing | Trail of Bits plugin | Stress-tests scoring, pricing, booking slots and limits |

The Trail of Bits plugins are declared in `.claude/settings.json`; Claude Code offers them after you trust the folder. If not, run `/plugin`, open the `trailofbits` marketplace and enable the ones above.

### Looked at but not added (and why)

| Skill | Reason |
|---|---|
| find-skills (vercel-labs/skills) | Fine for searching, but it installs the latest unpinned version automatically. New skills must go through the SkillSpector gate instead |
| Autonomous loop skills (ralph-loop and similar) | Run long unattended coding loops; too risky for a codebase handling student data and payments |
| deploy-to-vercel | Hosting is not decided yet |
| shadcn | Only if the team decides to use shadcn/ui components; scan again before adding |
| nextjs-security-scan (community) | Useful but from a small personal repo; Trail of Bits plugins cover the same ground |
| git-guardrails-claude-code | Good idea (blocks dangerous git commands) but changes personal Claude settings; a simpler deny list is in `.claude/settings.json` |

### Adding a new skill later

1. Ask Claude: "Use the skillspector-security-gate skill to check `<owner/repo>` skill `<name>`."
2. If approved, install it pinned: `npx skills add <owner/repo> --skill <name> -a claude-code --copy`.
3. Commit `.claude/skills/<name>` and `skills-lock.json` on a branch and open a pull request.

---

## Part 4: How to build a feature with Claude Code

Claude Code reads `CLAUDE.md` automatically, but it does not start building on its own. You give it one task at a time, using the requirement IDs from `docs/BACKEND_SRD.md`.

### The 8 steps for every task

1. **Update:** in GitHub Desktop click Fetch origin → Pull.
2. **Pick one requirement** (or a small group) from the SRD, e.g. `AUTH-01`.
3. **Ask for a plan first** (prompt A below). Read it. Correct anything wrong.
4. **Let Claude build it** (prompt B). It works on a new branch, writes tests, and verifies in the running app.
5. **Check it yourself:** run `pnpm dev`, open http://localhost:3000, try the feature, including wrong inputs.
6. **Security review** (prompt C).
7. **Push and open a pull request** in GitHub Desktop (Push origin → Create Pull Request). A teammate reviews it.
8. **After merge:** switch back to `main` and Pull.

### Prompt A: plan

```text
Read CLAUDE.md, then requirement AUTH-01 in docs/BACKEND_SRD.md and the matching section of the Frontend Style Guide.
Use the writing-plans skill to write a short plan: files to create or change, validation rules, tests, and how you will check the acceptance test.
Do not write code yet. If anything is unclear, use the grill-me skill and ask me.
```

### Prompt B: build

```text
The plan is approved. Create branch feature/AUTH-01-register.
Build it using test-driven-development: tests first, then code.
Follow CLAUDE.md security rules. After the code works, verify the page with the next-dev-loop skill.
Run pnpm lint, typecheck, tests and build. Fix every failure.
Commit with a message starting "AUTH-01:". Do not push. Then summarise what you built and anything marked [TBC].
```

### Prompt C: review before pushing

```text
Use differential-review on this branch compared with main, and spec-to-code-compliance against requirement AUTH-01 in docs/BACKEND_SRD.md.
List real issues only, fix them, re-run the tests, and use verification-before-completion before you tell me it is done.
```

### Prompt D: a bug

```text
Use systematic-debugging. The problem: <describe what happens and what you expected>. Find the cause before changing code, add a test that fails because of the bug, then fix it.
```

### Rules everyone follows

- One branch per task. Never work on `main` and never force-push.
- Never paste passwords, API keys or the database link into the chat or the code. They live in `.env.local` only.
- Claude commits; **you** decide when to push. Every pull request gets a human review.
- Do not build the live-lectures lab (SRD 4.19). It is plan only.
- If Claude suggests installing something new, run the SkillSpector gate first.
