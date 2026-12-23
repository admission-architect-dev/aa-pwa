import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { Report } from "@/features/psychometric/components/career-views";
import type { SummaryReport } from "@/features/psychometric/server/psy";
import { SpeakingOptions } from "@/features/speaking-ai/components/speaking-options";

import { type TutorAllowance, tutorLimitMessage } from "../constants/tutor.constants";
import { AllowanceNote } from "./tutor-workspace";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), notFound: vi.fn() }));

const text = (html: string) => html.replace(/<[^>]+>/g, "").replaceAll("&#x27;", "'");
const allowance = (over: Partial<TutorAllowance> = {}): TutorAllowance => ({ used: 0, limit: 5, premium: false, premiumForSale: false, resetsAt: "2026-12-25T00:00:00.000Z", ...over });

describe("premium wording (owner, 24 Dec 2026)", () => {
  it("the limit message uses the real limit and reset time, and mentions premium only when it's for sale", () => {
    expect(tutorLimitMessage(allowance())).toBe("You've used today's 5 free questions. They come back at 5:00 am Pakistan time.");
    expect(tutorLimitMessage(allowance({ limit: 1 }))).toBe("You've used today's 1 free question. It comes back at 5:00 am Pakistan time.");
    expect(tutorLimitMessage(allowance({ premiumForSale: true }))).toContain("You can get more with premium.");
    expect(tutorLimitMessage(allowance({ limit: 15, premium: true, premiumForSale: true }))).toBe("You've used today's 15 questions. They come back at 5:00 am Pakistan time.");
  });

  it("the tutor's note links to Payments only when premium is for sale and the student doesn't have it", () => {
    const note = (over: Partial<TutorAllowance>) => renderToStaticMarkup(<AllowanceNote allowance={allowance(over)} />);
    expect(text(note({ used: 2 }))).toBe("3 of 5 tutor uses left today. Resets at 5:00 am Pakistan time.");
    expect(text(note({ used: 5 }))).toBe("You've used today's 5 free questions. They come back at 5:00 am Pakistan time.");
    expect(note({ used: 5 })).not.toMatch(/premium|payments/i);
    expect(note({ premiumForSale: true })).toContain('href="/payments"');
    expect(note({ premiumForSale: true, premium: true })).not.toContain("/payments");
  });

  it("the Speaking page says Part 2 is one of three parts, and shows the full test only when told to", () => {
    const html = renderToStaticMarkup(<SpeakingOptions showFull={false} />);
    expect(html).toContain("Speaking Part 2: cue card practice");
    expect(html).toContain("one part of the three-part IELTS Speaking test");
    expect(html).not.toMatch(/Full Speaking test|premium/i);
    expect(renderToStaticMarkup(<SpeakingOptions showFull />)).toContain("Part of Speaking premium.");
  });

  it("the career test offers to sell the full report only when it's for sale; the counsellor can always unlock it", () => {
    const report: SummaryReport = { id: "r1", full: false, code: "RIA", top: [], createdAt: "2026-12-24T00:00:00.000Z" };
    const hidden = renderToStaticMarkup(<Report report={report} staff={false} />);
    expect(text(hidden)).toContain("Ask your counsellor to unlock it.");
    expect(hidden).not.toContain("/payments");
    expect(text(renderToStaticMarkup(<Report report={report} staff={false} forSale />))).toContain("Ask your counsellor to unlock it, or get the full report.");
  });
});
