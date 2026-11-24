import "server-only";

import { z } from "zod";

import type { AppEnvConfig } from "@/config/env";

import { AiUnavailableError } from "./ai-errors";

/**
 * SPEAK step 3: speech-to-text with word timings. Like the AI gateway, the one
 * way features reach a speech provider. Groq Whisper (free tier, no training
 * on data) by default; tests inject `deps.speech`.
 */
export type TranscribedWord = { word: string; start: number; end: number };
export type Transcription = { text: string; language: string; durationSeconds: number; words: TranscribedWord[] };

export type SpeechService = { transcribe(audio: Uint8Array, mime: string, requestId: string): Promise<Transcription> };

const ENDPOINT = "https://api.groq.com/openai/v1/audio/transcriptions";
const MODEL = "whisper-large-v3";
const TIMEOUT_MS = 60_000;

const responseSchema = z.object({
  text: z.string(),
  language: z.string().optional(),
  duration: z.number().optional(),
  words: z.array(z.object({ word: z.string(), start: z.number(), end: z.number() })).optional(),
});

/** Whisper reports the language by name ("english"); we keep ISO-ish codes. */
function languageCode(language: string | undefined): string {
  const value = (language ?? "").toLowerCase();
  if (value === "english" || value === "en") return "en";
  return value.slice(0, 12) || "unknown";
}

export function createGroqSpeech(env: Pick<AppEnvConfig, "groqApiKey">, fetchImpl: typeof fetch = fetch): SpeechService {
  return {
    async transcribe(audio, mime, requestId) {
      if (!env.groqApiKey) throw new AiUnavailableError("no key");
      const form = new FormData();
      form.append("file", new Blob([Buffer.from(audio)], { type: mime }), `answer.${mime.split("/")[1] ?? "webm"}`);
      form.append("model", MODEL);
      form.append("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "word");
      let response: Response;
      try {
        response = await fetchImpl(ENDPOINT, { method: "POST", headers: { authorization: `Bearer ${env.groqApiKey}` }, body: form, signal: AbortSignal.timeout(TIMEOUT_MS) });
      } catch {
        throw new AiUnavailableError("network or timeout");
      }
      if (!response.ok) throw new AiUnavailableError(`status ${response.status}`);
      const parsed = responseSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new AiUnavailableError("bad response");
      // Usage only, never the transcript (it's personal data).
      console.info(JSON.stringify({ level: "info", event: "speech.transcribed", provider: "groq", model: MODEL, requestId, seconds: parsed.data.duration ?? null }));
      return {
        text: parsed.data.text.trim(),
        language: languageCode(parsed.data.language),
        durationSeconds: parsed.data.duration ?? 0,
        words: (parsed.data.words ?? []).map((word) => ({ word: word.word.trim(), start: word.start, end: word.end })),
      };
    },
  };
}

export function speechFor(deps: { env: AppEnvConfig; speech?: SpeechService }): SpeechService {
  return deps.speech ?? createGroqSpeech(deps.env);
}
