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

export const UNKNOWN_ANSWER = "I couldn't find that in our published guides. A counsellor can help with your question.";
export const UNAVAILABLE_ANSWER = "The assistant isn't available right now. A counsellor can help with your question.";

export type AssistantReply = {
  status: "answered" | "unknown" | "unavailable";
  answer: string;
  citations: { title: string; href: string }[];
};

const unknownReply = (): AssistantReply => ({ status: "unknown", answer: UNKNOWN_ANSWER, citations: [] });

/** The answer as shown to the user, or the reason it can't be shown. */
function checkOutput(output: AssistantOutput, chunks: readonly RetrievedChunk[]): { reply: AssistantReply } | { problem: string } {
  if (output.status === "unknown") return { reply: unknownReply() };
  const answer = output.answer.trim();
  if (!answer) return { problem: "empty" };
  const cited = [...new Set(output.citedSourceIds)];
  const used = cited.map((id) => (/^S[1-9]$/.test(id) ? chunks[Number(id.slice(1)) - 1] : undefined));
  if (used.length === 0 || used.some((chunk) => !chunk)) return { problem: "citation" };
  const sourceText = chunks.map((chunk) => `${chunk.title}\n${chunk.section}\n${chunk.text}`).join("\n");
  const problem = answerProblem(answer, { sourceText, systemLines: SYSTEM_LINES });
  if (problem) return { problem };
  const citations = new Map(used.flatMap((chunk) => (chunk ? [[chunk.href, { title: chunk.title, href: chunk.href }] as const] : [])));
  return { reply: { status: "answered", answer, citations: [...citations.values()] } };
}

/** KB-02, KB-03, KB-04: answers only from approved text, and checks it before anyone sees it. */
export async function answerQuestion(
  input: { message: string; earlierQuestions: string[]; requestId: string },
  deps: { env: AppEnvConfig; clock: Clock; ai?: AiGateway },
  retriever: Retriever = retrieveChunks,
  /** KB-05: asked once, only when a model call is actually needed. */
  allowModelCall: () => Promise<boolean> = async () => true,
): Promise<AssistantReply> {
  const lastQuestion = input.earlierQuestions.at(-1);
  const chunks = await retriever(lastQuestion ? `${lastQuestion} ${input.message}` : input.message, deps);
  if (chunks.length === 0) return unknownReply();
  if (!(await allowModelCall())) return { status: "unavailable", answer: UNAVAILABLE_ANSWER, citations: [] };

  const gateway = aiGatewayFor(deps);
  const user = buildUserPrompt(input.message, input.earlierQuestions, chunks);
  for (let attempt = 0; attempt < MAX_TRIES; attempt += 1) {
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
      console.warn(JSON.stringify({ level: "warn", event: "assistant.answer_blocked", requestId: input.requestId, reason: checked.problem, attempt }));
    } catch (error) {
      if (error instanceof AiInvalidOutputError) continue;
      if (error instanceof AiUnavailableError) return { status: "unavailable", answer: UNAVAILABLE_ANSWER, citations: [] };
      throw error;
    }
  }
  return unknownReply();
}
