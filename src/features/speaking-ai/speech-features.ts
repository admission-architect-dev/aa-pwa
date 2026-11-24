import type { TranscribedWord } from "@/lib/ai/speech";

/**
 * SPEAK step 3: measurable features from word timings. Pure, so it's unit
 * tested. These go to the AI scorer alongside the transcript, so scores are
 * grounded in what was measured, not only in the text.
 */
export const FILLERS = new Set(["um", "uh", "er", "erm", "ah", "hmm", "like", "basically", "actually"]);
const PAUSE_SECONDS = 0.5;

export type SpeechFeatures = {
  /** Seconds of actual speech (sum of word spans). */
  speechSeconds: number;
  wordsPerMinute: number;
  pauses: number;
  longPauses: number;
  meanPauseSeconds: number;
  fillers: number;
  /** Distinct words / words (type-token ratio), 0–1. */
  lexicalVariety: number;
  wordCount: number;
};

const clean = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

export function speechFeatures(words: readonly TranscribedWord[]): SpeechFeatures {
  const tokens = words.map((word) => clean(word.word)).filter(Boolean);
  const speechSeconds = words.reduce((sum, word) => sum + Math.max(0, word.end - word.start), 0);
  const gaps: number[] = [];
  for (let i = 1; i < words.length; i += 1) {
    const gap = (words[i]?.start ?? 0) - (words[i - 1]?.end ?? 0);
    if (gap >= PAUSE_SECONDS) gaps.push(gap);
  }
  const span = words.length > 0 ? (words[words.length - 1]?.end ?? 0) - (words[0]?.start ?? 0) : 0;
  return {
    speechSeconds: Math.round(speechSeconds * 10) / 10,
    wordsPerMinute: span > 0 ? Math.round((tokens.length / span) * 60) : 0,
    pauses: gaps.length,
    longPauses: gaps.filter((gap) => gap >= 2).length,
    meanPauseSeconds: gaps.length ? Math.round((gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length) * 10) / 10 : 0,
    fillers: tokens.filter((token) => FILLERS.has(token)).length,
    lexicalVariety: tokens.length ? Math.round((new Set(tokens).size / tokens.length) * 100) / 100 : 0,
    wordCount: tokens.length,
  };
}

/** SPEAK-04: too little speech (under 20% of the allowed time) or not English → no band. */
export function scorable(speechSeconds: number, allowedSeconds: number, language: string): { ok: true } | { ok: false; reason: "not_enough_speech" | "not_english" } {
  if (language !== "en") return { ok: false, reason: "not_english" };
  if (speechSeconds < allowedSeconds * 0.2) return { ok: false, reason: "not_enough_speech" };
  return { ok: true };
}
