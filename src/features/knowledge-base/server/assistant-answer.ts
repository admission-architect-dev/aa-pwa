import "server-only";

import type { AppEnvConfig } from "@/config/env";
import { AiInvalidOutputError, AiUnavailableError } from "@/lib/ai/ai-errors";
import { type AiGateway, aiGatewayFor } from "@/lib/ai/gateway";
import type { Clock } from "@/lib/time/clock";

import { answerProblem } from "../utils/answer-checks";
import { ASSISTANT_JSON_SCHEMA, ASSISTANT_SYSTEM_PROMPT, assistantOutputSchema, type AssistantOutput, buildUserPrompt } from "./assistant-prompt";
import { retrieveChunks, type RetrievedChunk, type Retriever } from "./kb-retrieve";

/** Room for the model's reasoning as well as a short answer. */
const MAX_OUTPUT_TOKENS = 800;
const MAX_TRIES = 2;
const SYSTEM_LINES = ASSISTANT_SYSTEM_PROMPT.split("\n");

export const UNKNOWN_ANSWER = "I can't answer that one reliably. A counsellor can help with your question.";
export const OFF_TOPIC_ANSWER = "I can only help with studying abroad: countries, courses, applications, tests, visas, funding and student life. A counsellor can help with anything else about your plans.";
export const UNAVAILABLE_ANSWER = "The assistant isn't available right now. A counsellor can help with your question.";

/**
 * `answered`: from a published guide, with its links. `general`: no guide covers
 * it, so a general explanation the screen must label as not from our guides.
 */
export type AssistantReply = {
  status: "answered" | "general" | "unknown" | "unavailable";
  answer: string;
  citations: { title: string; href: string }[];
};

const unknownReply = (): AssistantReply => ({ status: "unknown", answer: UNKNOWN_ANSWER, citations: [] });
const offTopicReply = (): AssistantReply => ({ status: "unknown", answer: OFF_TOPIC_ANSWER, citations: [] });
const unavailableReply = (): AssistantReply => ({ status: "unavailable", answer: UNAVAILABLE_ANSWER, citations: [] });

/** The prompt escapes sources, so a model may copy those escapes back. `&amp;` goes last. */
function fromData(value: string): string {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}

/** The answer as shown to the user, or the reason it can't be shown. */
function checkOutput(output: AssistantOutput, chunks: readonly RetrievedChunk[]): { reply: AssistantReply } | { problem: string } {
  // The model's own words are never shown for a refusal: the text is fixed.
  if (output.status === "unknown") return { reply: unknownReply() };
  if (output.status === "off_topic") return { reply: offTopicReply() };
  const answer = fromData(output.answer).trim();
  if (!answer) return { problem: "empty" };

  if (output.status === "general") {
    // No source text: no figure, amount, link or contact detail can pass, and no guide link is shown.
    const problem = answerProblem(answer, { sourceText: "", systemLines: SYSTEM_LINES, general: true });
    return problem ? { problem } : { reply: { status: "general", answer, citations: [] } };
  }

  const cited = [...new Set(output.citedSourceIds)];
  const used = cited.map((id) => (/^S[1-9]$/.test(id) ? chunks[Number(id.slice(1)) - 1] : undefined));
  if (used.length === 0 || used.some((chunk) => !chunk)) return { problem: "citation" };
  // Only what it cited: a figure from a source it didn't use is still unsupported.
  const sourceText = used.map((chunk) => (chunk ? `${chunk.title}\n${chunk.section}\n${chunk.text}` : "")).join("\n");
  const problem = answerProblem(answer, { sourceText, systemLines: SYSTEM_LINES });
  if (problem) return { problem };
  const citations = new Map(used.flatMap((chunk) => (chunk ? [[chunk.href, { title: chunk.title, href: chunk.href }] as const] : [])));
  return { reply: { status: "answered", answer, citations: [...citations.values()] } };
}

/**
 * KB-02, KB-03, KB-04 (mixed mode): guides first, with citations; otherwise a
 * labelled general answer for a study-abroad question. Every answer is checked
 * before anyone sees it.
 */
export async function answerQuestion(
  input: { message: string; earlierQuestions: string[]; requestId: string },
  deps: { env: AppEnvConfig; clock: Clock; ai?: AiGateway },
  retriever: Retriever = retrieveChunks,
  /** KB-05: asked before every model call, including a regeneration. */
  allowModelCall: (attempt: number) => Promise<boolean> = async () => true,
): Promise<AssistantReply> {
  const lastQuestion = input.earlierQuestions.at(-1);
  let chunks: RetrievedChunk[];
  try {
    chunks = await retriever(lastQuestion ? `${input.message} ${lastQuestion}` : input.message, deps);
  } catch {
    // A database error can quote the query, so only the event is logged.
    console.error(JSON.stringify({ level: "error", event: "assistant.search_failed", requestId: input.requestId }));
    return unavailableReply();
  }

  // No matching guide still asks the model, with an empty source list, for a general answer.
  const gateway = aiGatewayFor(deps);
  const user = buildUserPrompt(input.message, input.earlierQuestions, chunks);
  for (let attempt = 0; attempt < MAX_TRIES; attempt += 1) {
    if (!(await allowModelCall(attempt))) return unavailableReply();
    try {
      const output = await gateway.completeJson({
        system: ASSISTANT_SYSTEM_PROMPT,
        user,
        schema: assistantOutputSchema,
        jsonSchema: ASSISTANT_JSON_SCHEMA,
        maxTokens: MAX_OUTPUT_TOKENS,
        requestId: input.requestId,
      });
      const checked = checkOutput(output, chunks);
      if ("reply" in checked) return checked.reply;
      // KB-04: every blocked answer is logged, by reason only and never with its text.
      console.warn(JSON.stringify({ level: "warn", event: "assistant.answer_blocked", requestId: input.requestId, mode: output.status, reason: checked.problem, attempt }));
    } catch (error) {
      if (error instanceof AiInvalidOutputError) continue;
      if (error instanceof AiUnavailableError) return unavailableReply();
      throw error;
    }
  }
  return unknownReply();
}
