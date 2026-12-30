import { readFileSync } from "node:fs";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("../server/cost-queries", () => ({ getCachedCostOptions: async () => null }));

import CostCalculatorPage, { metadata } from "@/app/(public)/cost-calculator/page";
import { GUIDE_STAGES, RELATED_TOOLS } from "@/features/content/constants/article-links";
import { DestinationPage } from "@/features/destinations/components/destination-page";
import { DESTINATIONS, UK_STUDENT_VISA_MONEY } from "@/features/destinations/data/destinations";
import { jsonLdFaq, visibleFaq, visibleText } from "@/lib/seo/test-helpers";

import { COST_FAQ, CostGuide, EstimateNote, VISA_MONEY_ID } from "./cost-guide";

const html = renderToStaticMarkup(<CostGuide />);
const text = visibleText(html).replace(/\s+/g, " ");

describe("cost calculator page", () => {
  it("uses the approved search title, without the brand, and description", () => {
    expect(metadata.title).toEqual({ absolute: "UK student cost of living calculator" });
    expect(metadata.description).toBe(
      "Work out your monthly budget as a student in the UK: rent, food, transport and personal spending, in the city centre or suburbs. Free, no sign-up needed.",
    );
  });

  it("has one matching heading, with the guide text outside the calculator's loading boundary", () => {
    const page = CostCalculatorPage();
    const json = JSON.stringify(page, (key, value) => (typeof value === "function" ? value.name : key === "_owner" || key === "_store" ? undefined : value));
    expect(json).toContain('"title":"UK student cost of living calculator"');
    // The guide renders on its own, synchronously: nothing in it waits for data or for JavaScript.
    expect(html).toContain("<h2");
    expect(readFileSync("src/features/cost/components/cost-guide.tsx", "utf8")).not.toContain('"use client"');
  });

  it("says beside the calculator that it isn't the amount the visa asks for", () => {
    const note = renderToStaticMarkup(<EstimateNote />);
    expect(visibleText(note)).toContain("This is an estimate of your living costs, not the amount the visa asks for.");
    expect(note).toContain(`href="#${VISA_MONEY_ID}"`);
    expect(html).toContain(`id="${VISA_MONEY_ID}"`);
  });

  it("has the four sections and the links", () => {
    for (const heading of ["What the calculator includes", "What you must show for a UK Student visa", "Ways to spend less", "Questions about UK living costs"]) expect(text).toContain(heading);
    expect(text).toContain("Tuition isn't included");
    for (const href of ["/guides/uk-student-visa-step-by-step", "/study-in/uk", "/insights/what-studying-in-the-uk-really-costs"]) expect(html).toContain(`href="${href}"`);
  });

  it("has a visible FAQ of four questions that matches its JSON-LD exactly", () => {
    expect(COST_FAQ).toHaveLength(4);
    expect(visibleFaq(html)).toEqual(COST_FAQ);
    expect(jsonLdFaq(html)).toEqual(COST_FAQ);
  });

  it("explains that the visa living costs come on top of the tuition on the CAS and are held for 28 days", () => {
    const answer = COST_FAQ.find((item) => item.question.includes("must I show"))!.answer;
    expect(answer).toContain("on top of the rest of your first year's tuition, as stated on your CAS");
    expect(answer).toContain("28 days in a row");
  });

  it("shows only the visa amounts held in the UK destination data", () => {
    const { londonPerMonth, elsewherePerMonth } = UK_STUDENT_VISA_MONEY;
    expect(new Set(`${text} ${JSON.stringify(COST_FAQ)}`.match(/£[\d,.]+/g))).toEqual(new Set([londonPerMonth, elsewherePerMonth]));
    const uk = DESTINATIONS.find((destination) => destination.slug === "uk")!;
    expect(uk.goodToKnow.find((item) => item.title === "Money to show")!.text).toContain(`${londonPerMonth} a month for living costs in London or ${elsewherePerMonth} a month elsewhere`);
    expect(readFileSync("src/features/cost/components/cost-guide.tsx", "utf8")).not.toMatch(/£/);
  });

  it("is never described elsewhere as covering tuition or visa funds", () => {
    const covers = "Rent, food, transport and personal spending, worked out for the city centre or suburbs.";
    const uk = renderToStaticMarkup(<DestinationPage destination={DESTINATIONS.find((destination) => destination.slug === "uk")!} />);
    const band = uk.match(/<section aria-labelledby="destination-cost-title"[\s\S]*?<\/section>/)![0];
    expect(visibleText(band)).toContain(covers);
    expect(RELATED_TOOLS["cost-calculator"].text).toBe(covers);
    const labels = Object.values(GUIDE_STAGES).flatMap((stage) => stage.tools.filter((tool) => tool.href === "/cost-calculator").map((tool) => tool.label));
    expect(labels.length).toBeGreaterThan(0);
    for (const words of [visibleText(band), ...labels]) expect(words).not.toMatch(/tuition|funds/i);
  });
});
