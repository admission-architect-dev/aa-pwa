import "server-only";

import { z } from "zod";

import { AiInvalidOutputError, AiUnavailableError } from "./ai-errors";

const ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const TIMEOUT_MS = 20_000;

const responseSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).optional(),
});

export type ProviderRequest = { system: string; user: string; jsonSchema: object; maxTokens: number };
export type ProviderReply = { content: string; promptTokens: number; completionTokens: number };

const errorBodySchema = z.object({ error: z.object({ code: z.string().regex(/^[a-z0-9_]{1,60}$/) }) });

/** The provider's error code ("json_validate_failed"), or null. Anything that isn't a plain code is dropped. */
function errorCodeOf(body: unknown): string | null {
  const parsed = errorBodySchema.safeParse(body);
  return parsed.success ? parsed.data.error.code : null;
}

/** Never includes the provider's response body in an error, only its error code: the rest can echo the prompt. */
export async function groqComplete(request: ProviderRequest, options: { apiKey: string | null; model: string; fetchImpl: typeof fetch }): Promise<ProviderReply> {
  if (!options.apiKey) throw new AiUnavailableError("no key");
  let response: Response;
  try {
    response = await options.fetchImpl(ENDPOINT, {
      method: "POST",
      headers: { authorization: `Bearer ${options.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: options.model,
        temperature: 0.2,
        max_completion_tokens: request.maxTokens,
        stream: false,
        response_format: { type: "json_schema", json_schema: { name: "assistant_reply", strict: true, schema: request.jsonSchema } },
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.user },
        ],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new AiUnavailableError("network or timeout");
  }
  if (!response.ok) {
    // R141: only the short error code is kept (the message and failed_generation can echo the prompt).
    const code = errorCodeOf(await response.json().catch(() => null));
    // Groq answers 400 json_validate_failed when the reply didn't come out as valid JSON, e.g. when a
    // reasoning model runs out of tokens first. That is bad output, which a caller may retry.
    if (code === "json_validate_failed") throw new AiInvalidOutputError(code);
    throw new AiUnavailableError(`status ${response.status}${code ? ` (${code})` : ""}`, [400, 401, 403, 404, 422].includes(response.status));
  }
  const parsed = responseSchema.safeParse(await response.json().catch(() => null));
  const content = parsed.success ? parsed.data.choices[0]?.message.content : null;
  if (!parsed.success || !content) throw new AiInvalidOutputError();
  return { content, promptTokens: parsed.data.usage?.prompt_tokens ?? 0, completionTokens: parsed.data.usage?.completion_tokens ?? 0 };
}
