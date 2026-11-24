import { describe, expect, it } from "vitest";

import { roundIelts } from "@/features/mock-engine/scoring";

import { scorable, speechFeatures } from "./speech-features";

describe("SPEAK features and bands", () => {
  it("measures rate, pauses, fillers and variety from word timings", () => {
    const words = [
      { word: "I", start: 0, end: 0.2 },
      { word: "think,", start: 0.25, end: 0.6 },
      { word: "um", start: 1.4, end: 1.6 },
      { word: "travel", start: 1.7, end: 2.1 },
      { word: "is", start: 4.5, end: 4.6 },
      { word: "travel", start: 4.7, end: 5.0 },
    ];
    const features = speechFeatures(words);
    expect(features).toMatchObject({ wordCount: 6, pauses: 2, longPauses: 1, fillers: 1, lexicalVariety: 0.83 });
    expect(features.wordsPerMinute).toBe(72);
  });

  it("SPEAK-03 acceptance: official rounding of the four-criteria average", () => {
    expect(roundIelts(6.25)).toBe(6.5);
    expect(roundIelts(6.75)).toBe(7);
    expect(roundIelts(6.125)).toBe(6);
    expect(roundIelts((6 + 7 + 6 + 6) / 4)).toBe(6.5);
  });

  it("SPEAK-04 acceptance: silence or non-English gets no band", () => {
    expect(scorable(0, 60, "en")).toEqual({ ok: false, reason: "not_enough_speech" });
    expect(scorable(11, 60, "en")).toEqual({ ok: false, reason: "not_enough_speech" });
    expect(scorable(13, 60, "en")).toEqual({ ok: true });
    expect(scorable(40, 60, "urdu")).toEqual({ ok: false, reason: "not_english" });
  });
});
