import "server-only";

import type { z } from "zod";

import type { AppEnvConfig } from "@/config/env";

import { AiInvalidOutputError, AiUnavailableError } from "./ai-errors";
import { groqComplete, type ProviderReply } from "./groq-provider";

export const DEFAULT_AI_MODEL = "openai/gpt-oss-20b";

export type AiRequest<T> = {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  /** Strict JSON schema: every property required, no additional properties. */
  jsonSchema: object;
  maxTokens: number;
  requestId: string;
};

/** KB-10: the one way any feature reaches an AI provider. */
export type AiGateway = { completeJson<T>(request: AiRequest<T>): Promise<T> };

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    throw new AiInvalidOutputError();
  }
}

export function createAiGateway(env: Pick<AppEnvConfig, "groqApiKey" | "aiModel">, fetchImpl: typeof fetch = fetch): AiGateway {
  const model = env.aiModel ?? DEFAULT_AI_MODEL;
  return {
    async completeJson<T>(request: AiRequest<T>): Promise<T> {
      const started = performance.now();
      let reply: ProviderReply;
      try {
        reply = await groqComplete(request, { apiKey: env.groqApiKey, model, fetchImpl });
      } catch (error) {
        const kind = error instanceof AiUnavailableError ? error.message : "invalid_output";
        console.error(JSON.stringify({ level: "error", event: "ai.completion_failed", provider: "groq", model, requestId: request.requestId, reason: kind }));
        throw error;
      }
      // Usage only: message content never goes in the logs. Cost is null on the free tier.
      console.info(
        JSON.stringify({
          level: "info",
          event: "ai.completion",
          provider: "groq",
          model,
          requestId: request.requestId,
          promptTokens: reply.promptTokens,
          completionTokens: reply.completionTokens,
          costUsd: null,
          latencyMs: Math.round(performance.now() - started),
        }),
      );
      const parsed = request.schema.safeParse(parseJson(reply.content));
      if (!parsed.success) throw new AiInvalidOutputError();
      return parsed.data;
    },
  };
}

/** Tests inject `deps.ai`; everything else uses the configured provider. */
export function aiGatewayFor(deps: { env: AppEnvConfig; ai?: AiGateway }): AiGateway {
  return deps.ai ?? createAiGateway(deps.env);
}
