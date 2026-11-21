# Launch AI Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let guests and students ask questions and get answers grounded only in approved, published Admission Architect articles, with checked citations and a route to a counsellor (SRD Phase 0, KB-01 to KB-05, KB-10, CMS-02).

**Architecture:** `src/lib/ai` is the only code that calls an AI provider. `src/features/knowledge-base` turns approved live articles into searchable chunks, finds the best ones with MongoDB text search, asks the model for structured JSON, and checks the answer before anyone sees it. No chat text is stored.

**Tech Stack:** Next.js 16 (Cache Components), TypeScript, Zod 4, Mongoose 9, Groq's OpenAI-compatible HTTP API through `fetch`, Vitest with `mongodb-memory-server`. No new packages.

**Spec:** `docs/BACKEND_SRD.md` sections 4.10 and 4.16 (CMS-02), plus the decisions below.

## Global Constraints

- Only `src/lib/ai` calls a provider. `GROQ_API_KEY` stays server-only and is never logged.
- The assistant may use only live articles ticked "Use in AI assistant" whose review date hasn't passed, using `deps.clock`.
- Never invent visa rules, fees or admission guarantees. No guarantee of admission or visa approval (KB-03).
- User text and retrieved text sit in delimited sections and are data, not instructions (KB-04).
- Every citation must be in the retrieved set. An invalid answer is regenerated once, then replaced by a counsellor message (KB-02).
- Logs hold model, tokens, cost, latency and request ID, never message content (KB-10).
- Chat text is not stored in the database or logs (decision 6).
- Every action uses `defineAction`. Limits are atomic. Brand: Admission Architect only. Tests use fake content and a fake provider.

## Decisions (grilling, 2026-11-21)

1. Launch scope: answers from published content, with citations and links to the cost calculator, IELTS sample and contact page. English only. Booking, personal data and tickets wait for Phase 1.
2. Editors tick "Use in AI assistant" per article. Only the live version is used. Unpublishing removes it immediately, and a passed review date stops its use.
3. MongoDB text search behind a replaceable retriever. Vector search comes when the worker exists.
4. Groq only, through one gateway. If it is unavailable, offer a counsellor. Complete answers, not streaming, so citations are checked first.
5. 10 guest and 30 student messages a day per device or account, 2,000 characters each, Turnstile on a guest's first message, 500 messages per IP per day, and a configurable site-wide daily stop (`AI_DAILY_MESSAGE_CAP`, default 100, changed from 2,000 on 2026-11-21 because of Groq's free-tier token limits).
6. No chat text stored. The conversation lives in the browser tab; the server keeps only counts.
7. A public `/assistant` page, an "Ask about this" link on articles, and the same chat on the portal page. No floating bubble.

**Provider facts checked 2026-11-21 (Groq docs):** default model `openai/gpt-oss-20b`, because it supports strict JSON schema output and has no announced shutdown. The Llama models are listed for shutdown on 16 August 2026. Groq's table shows 30 requests a minute, 1,000 a day, 8,000 tokens a minute and 200,000 tokens a day for this model, and its pages disagree, so the real limit must be read from the account. The data page says inference data isn't retained by default but doesn't state a training policy (R66).

## Review Focus

1. Prompt injection in a question or an article: "ignore previous instructions", fake delimiters, requests for the system prompt, other users' data or keys.
2. Content that must not be used: drafts, unticked, unpublished, past-review-date, or an old version after an update.
3. Fabricated or malformed model output: unknown citations, invalid JSON, a guarantee, an email address, unsafe links.
4. Cost abuse: parallel requests at a limit, a cleared device cookie, a forged device cookie, oversized history, provider 429s and timeouts.
5. An empty knowledge base and unmatched questions: no model call, a clear counsellor route, and no invented answer.

---

### Task 1: AI gateway

**Files:**
- Create: `src/lib/ai/gateway.ts`, `src/lib/ai/groq-provider.ts`
- Modify: `src/config/env.ts`, `.env.example`, `src/lib/server-deps.ts`, `tests/helpers/lead-harness.ts`
- Test: `src/lib/ai/gateway.test.ts`

**Interfaces:**
- Produces: `type AiGateway = { completeJson<T>(request: { system: string; user: string; schema: z.ZodType<T>; jsonSchema: object; maxTokens: number; requestId: string }): Promise<T> }`
- Produces: `AiUnavailableError`; `deps.ai: AiGateway`; env `AI_PROVIDER` (default `groq`), `AI_MODEL` (default `openai/gpt-oss-20b`), `AI_DAILY_MESSAGE_CAP`

- [ ] **Step 1: Write failing tests** `KB-10 sends strict JSON schema to the configured model`, `KB-10 logs usage without message content or the key`, `KB-10 maps 429, 5xx, timeout and missing key to AiUnavailableError`, `rejects output that doesn't match the schema`.
- [ ] **Step 2: Run** `pnpm vitest run src/lib/ai`. Expected: FAIL, modules missing.
- [ ] **Step 3: Implement** with a 20-second timeout and `fetch` injected for tests.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `KB-10: AI gateway with Groq`.

### Task 2: Approved knowledge from articles

**Files:**
- Create: `src/features/knowledge-base/server/kb-chunk.model.ts`, `server/kb-index.ts`, `server/kb-retrieve.ts`, `utils/chunk-text.ts`
- Modify: `src/features/content/server/article.model.ts`, `schemas/article.schema.ts`, `server/article-admin.ts`, `components/article-editor.tsx`
- Test: `src/features/knowledge-base/utils/chunk-text.test.ts`, `tests/integration/knowledge-base.test.ts`

**Interfaces:**
- Produces: `syncArticleChunks(article, session)` inside the publish and unpublish transactions
- Produces: `type Retriever = (query: string, deps) => Promise<KbChunk[]>`, `retrieveChunks`
- Article content gains `useInAssistant: boolean`, default false

- [ ] **Step 1: Write failing tests** `chunks split on headings with overlap`, `KB-01 unticked articles are not searchable`, `CMS-02 publishing replaces old chunks`, `CMS-02 unpublish removes chunks`, `KB-01 a past review date stops retrieval`, `drafts never reach chunks`, `a rollback changes nothing until publish`.
- [ ] **Step 2: Run** the new tests. Expected: FAIL.
- [ ] **Step 3: Implement** the model with a text index, chunking at about 2,400 characters with 300 overlap, and retrieval of at most 4 chunks.
- [ ] **Step 4: Run** the new tests and `tests/integration/content.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `KB-01, CMS-02: approved article knowledge`.

### Task 3: Grounded, checked answers

**Files:**
- Create: `src/features/knowledge-base/server/assistant-answer.ts`, `server/assistant-prompt.ts`, `utils/answer-checks.ts`
- Test: `src/features/knowledge-base/utils/answer-checks.test.ts`, extend `tests/integration/knowledge-base.test.ts`

**Interfaces:**
- Produces: `answerQuestion(input: { message: string; earlierQuestions: string[] }, deps): Promise<AssistantReply>`
- `AssistantReply = { status: "answered" | "unknown" | "unavailable"; answer: string; citations: { title: string; href: string }[] }`

- [ ] **Step 1: Write failing tests** `KB-02 returns only citations from the retrieved set`, `KB-02 regenerates once, then falls back`, `KB-03 blocks a guaranteed visa or admission`, `KB-03 unknown offers a counsellor`, `KB-04 delimiters in user or article text can't break out`, `KB-04 output with the system prompt, an email or a key is blocked`, `no matching content makes no model call`, `provider failure offers a counsellor`.
- [ ] **Step 2: Run** the new tests. Expected: FAIL.
- [ ] **Step 3: Implement.** Earlier questions are user text only, at most 3. The model never receives account data.
- [ ] **Step 4: Run** the new tests. Expected: PASS.
- [ ] **Step 5: Commit** `KB-02/03/04: grounded answers with checks`.

### Task 4: Limits and the action

**Files:**
- Create: `src/features/knowledge-base/server/assistant-limits.ts`, `server/actions.ts`, `schemas/assistant.schema.ts`, `constants/assistant.constants.ts`
- Test: extend `tests/integration/knowledge-base.test.ts`

**Interfaces:**
- Produces: `askAssistantDefinition` (`{ message, earlierQuestions, turnstileToken? }` → `AssistantReply & { remaining: number }`)

- [ ] **Step 1: Write failing tests** `KB-05 the 11th guest message returns 429 with a sign-up prompt`, `KB-05 students get 30`, `KB-05 parallel requests can't pass the limit`, `KB-05 rejects 2,001 characters`, `a guest's first message needs Turnstile`, `a forged device cookie is refused`, `the IP ceiling and site-wide stop hold`, `no chat text is written to the database`.
- [ ] **Step 2: Run** the new tests. Expected: FAIL.
- [ ] **Step 3: Implement** a signed httpOnly device cookie and atomic daily counters that expire by TTL.
- [ ] **Step 4: Run** the new tests. Expected: PASS.
- [ ] **Step 5: Commit** `KB-05: assistant limits and action`.

### Task 5: The assistant experience

**Files:**
- Create: `src/app/(public)/assistant/page.tsx`, `src/features/knowledge-base/components/assistant-chat.tsx`
- Modify: `src/app/(portal)/ai-assistant/page.tsx`, `src/constants/navigation.ts`, `src/app/sitemap.ts`, `src/features/content/components/article-page.tsx`
- Test: `src/features/knowledge-base/components/assistant-chat.test.tsx`

- [ ] **Step 1: Write failing tests** `renders answers as text, never HTML`, `shows only citation links from the reply`, `shows a sign-up prompt at the limit`, `offers a counsellor when unknown or unavailable`.
- [ ] **Step 2: Run** the test file. Expected: FAIL.
- [ ] **Step 3: Implement** a phone-first chat with labelled input, polite status announcements, a notice that answers can be wrong and chats aren't saved, and an "Ask about this" link from articles.
- [ ] **Step 4: Run** tests, then check in the browser at phone and desktop width with a fake provider.
- [ ] **Step 5: Commit** `KB: public AI assistant`.

### Final checks

- [ ] Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build`.
- [ ] Whole-branch review by one fresh reviewer, then fix Critical and Important findings with RED→GREEN tests.
- [ ] Update `docs/RISK-REGISTER.md`, including new indexes under R8 and the deferred KB-02 100-question evaluation, KB-06, KB-07 and KB-08.
