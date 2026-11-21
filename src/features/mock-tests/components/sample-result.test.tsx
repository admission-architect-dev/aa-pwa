import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { SampleScore } from "./sample-result";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const score = {
  correct: 9,
  total: 13,
  byType: {
    true_false_not_given: { correct: 4, total: 5 },
    single_choice: { correct: 3, total: 4 },
    gap_fill: { correct: 2, total: 4 },
  },
};

describe("SampleScore (MOCK-06, MOCK-13)", () => {
  it("guest result shows score and no band", () => {
    const html = renderToStaticMarkup(<SampleScore score={score} />);
    expect(html).toContain("9 of 13");
    expect(html).toContain("True, False or Not Given");
    expect(html).toContain("not an official IELTS result");
    expect(html.toLowerCase()).not.toMatch(/\bband\b/);
  });
});
