import "server-only";

import type { z } from "zod";

import type { AppEnvConfig } from "@/config/env";

import { PRICES, releaseSpend, reserveSpend, settleSpend } from "@/lib/guard/spend";
import type { Clock } from "@/lib/time/clock";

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
  /** Who the call is for (GUARD-07 in-flight limit, GUARD-12 spend per user). */
  userId?: string | null;
  /** Called with the provider's token counts when it answers. */
  onUsage?: (usage: { promptTokens: number; completionTokens: number }) => void;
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
        const kind = error instanceof AiUnavailableError ? error.message : error instanceof AiInvalidOutputError && error.code ? `invalid_output (${error.code})` : "invalid_output";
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
      request.onUsage?.({ promptTokens: reply.promptTokens, completionTokens: reply.completionTokens });
      const parsed = request.schema.safeParse(parseJson(reply.content));
      if (!parsed.success) throw new AiInvalidOutputError();
      return parsed.data;
    },
  };
}

/** Feature name from a request id like "uni-explain-…" (for the spend dashboard). */
function featureOf(requestId: string): string {
  return requestId.split("-").slice(0, 2).join("-").slice(0, 40) || "ai";
}

/**
 * GUARD-05/07/12/13/14 around any gateway: switched off or over budget means a
 * friendly "unavailable"; otherwise the estimate is reserved first, then settled
 * with the real token count (or released on a temporary failure).
 */
export function guardedGateway(inner: AiGateway, deps: { env: AppEnvConfig; clock: Clock }): AiGateway {
  return {
    async completeJson<T>(request: AiRequest<T>): Promise<T> {
      const estimatedTokens = request.maxTokens + Math.ceil((request.system.length + request.user.length) / 4);
      const toMicro = (tokens: number) => Math.ceil((tokens / 1000) * PRICES.aiPerThousandTokens);
      const reservation = await reserveSpend("ai", toMicro(estimatedTokens), request.userId ?? null, deps);
      let tokens: number | null = null;
      const usage = (ok: boolean) => {
        const units = tokens ?? estimatedTokens;
        return { feature: featureOf(request.requestId), userId: request.userId ?? null, units, unitKind: "tokens" as const, costMicro: toMicro(units), ok };
      };
      try {
        const result = await inner.completeJson({
          ...request,
          onUsage: (counts) => {
            tokens = counts.promptTokens + counts.completionTokens;
            request.onUsage?.(counts);
          },
        });
        await settleSpend(reservation, usage(true), deps.clock.now());
        return result;
      } catch (error) {
        // No answer at all: nothing was billed. An unusable answer still used tokens.
        if (error instanceof AiUnavailableError) await releaseSpend(reservation);
        else await settleSpend(reservation, usage(false), deps.clock.now());
        throw error;
      }
    },
  };
}

/** Tests inject `deps.ai`; everything else uses the configured provider. Both go through the spend guard. */
export function aiGatewayFor(deps: { env: AppEnvConfig; clock: Clock; ai?: AiGateway }): AiGateway {
  return guardedGateway(deps.ai ?? createAiGateway(deps.env), deps);
}
