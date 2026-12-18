import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { AiInvalidOutputError, AiUnavailableError } from "./ai-errors";
import { createAiGateway } from "./gateway";

const KEY = "gsk_fake_key_for_tests";
const schema = z.object({ answer: z.string() });
const request = {
  system: "FAKE SYSTEM TEXT",
  user: "FAKE USER QUESTION",
  schema,
  jsonSchema: { type: "object", properties: { answer: { type: "string" } }, required: ["answer"], additionalProperties: false },
  maxTokens: 300,
  requestId: "req-1",
};

const reply = (content: string) =>
  Response.json({ choices: [{ message: { content } }], usage: { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 } });

function gateway(fetchImpl: typeof fetch, key: string | null = KEY) {
  return createAiGateway({ groqApiKey: key, aiModel: "fake/model" }, fetchImpl);
}

describe("AI gateway (KB-10)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("KB-10 sends strict JSON schema to the configured model", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => reply('{"answer":"Fake"}'));
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    await expect(gateway(fetchImpl).completeJson(request)).resolves.toEqual({ answer: "Fake" });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      model: "fake/model",
      max_completion_tokens: 300,
      stream: false,
      response_format: { type: "json_schema", json_schema: { strict: true, schema: request.jsonSchema } },
      messages: [
        { role: "system", content: "FAKE SYSTEM TEXT" },
        { role: "user", content: "FAKE USER QUESTION" },
      ],
    });
  });

  it("KB-10 logs usage without message content or the key", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    await gateway(vi.fn<typeof fetch>(async () => reply('{"answer":"SECRET ANSWER"}'))).completeJson(request);
    const line = String(log.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toMatchObject({ event: "ai.completion", provider: "groq", model: "fake/model", promptTokens: 11, completionTokens: 7, requestId: "req-1" });
    for (const secret of [KEY, "FAKE SYSTEM TEXT", "FAKE USER QUESTION", "SECRET ANSWER"]) expect(line).not.toContain(secret);
  });

  it.each([429, 500, 503])("KB-10 maps HTTP %i to AiUnavailableError", async (status) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(gateway(vi.fn<typeof fetch>(async () => new Response("provider says FAKE USER QUESTION", { status }))).completeJson(request)).rejects.toBeInstanceOf(AiUnavailableError);
  });

  it("KB-10 maps a timeout or network failure to AiUnavailableError", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(gateway(vi.fn<typeof fetch>(async () => Promise.reject(new DOMException("timed out", "TimeoutError")))).completeJson(request)).rejects.toBeInstanceOf(AiUnavailableError);
  });

  it("KB-10 treats a missing key as unavailable and never calls the provider", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(gateway(fetchImpl, null).completeJson(request)).rejects.toBeInstanceOf(AiUnavailableError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("KB-10 reports a 400, such as a retired model, as an outage and not as bad output", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const retired = Response.json({ error: { message: "model gone", type: "invalid_request_error" } }, { status: 400 });
    await expect(gateway(vi.fn<typeof fetch>(async () => retired)).completeJson(request)).rejects.toBeInstanceOf(AiUnavailableError);
  });

  it("R141 logs the provider's error code for a 400, never its message or the student's text", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const retired = Response.json({ error: { message: "FAKE USER QUESTION echoed", type: "invalid_request_error", code: "model_decommissioned" } }, { status: 400 });
    const failure = gateway(vi.fn<typeof fetch>(async () => retired)).completeJson(request);
    await expect(failure).rejects.toBeInstanceOf(AiUnavailableError);
    await expect(failure).rejects.toMatchObject({ message: "AI provider unavailable: status 400 (model_decommissioned)", permanent: true });
    const logged = error.mock.calls.flat().join(" ");
    expect(logged).toContain("model_decommissioned");
    expect(logged).not.toContain("FAKE USER QUESTION");
  });

  it("R141 treats Groq's json_validate_failed 400 as bad output worth another try, without logging the failed text", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cutOff = Response.json(
      { error: { message: "max completion tokens reached before generating a valid document", type: "invalid_request_error", code: "json_validate_failed", failed_generation: "FAKE USER QUESTION" } },
      { status: 400 },
    );
    await expect(gateway(vi.fn<typeof fetch>(async () => cutOff)).completeJson(request)).rejects.toBeInstanceOf(AiInvalidOutputError);
    const logged = error.mock.calls.flat().join(" ");
    expect(logged).toContain("json_validate_failed");
    expect(logged).not.toContain("FAKE USER QUESTION");
    expect(logged).not.toContain("max completion tokens");
  });

  it("R141 ignores an error code that doesn't look like a code", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const odd = Response.json({ error: { code: "FAKE USER QUESTION" } }, { status: 400 });
    await expect(gateway(vi.fn<typeof fetch>(async () => odd)).completeJson(request)).rejects.toMatchObject({ message: "AI provider unavailable: status 400" });
  });

  it.each(["not json", '{"wrong":1}'])("rejects output that doesn't match the schema: %s", async (content) => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    await expect(gateway(vi.fn<typeof fetch>(async () => reply(content))).completeJson(request)).rejects.toBeInstanceOf(AiInvalidOutputError);
  });
});
