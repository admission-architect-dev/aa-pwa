import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("../server/actions", () => ({ getFinderQuiz: vi.fn(), saveFinderQuiz: vi.fn(), getRightFitResults: vi.fn(), getCostGuide: vi.fn(), searchUniversities: vi.fn(), explainUniversityResults: vi.fn(), addFavourite: vi.fn(), removeFavourite: vi.fn() }));
vi.mock("@/features/profiles/server/actions", () => ({ addTestScore: vi.fn() }));

import { QUIZ_BUDGET_BANDS, QUIZ_ENGLISH_TESTS, QUIZ_INTERESTS, QUIZ_PRIORITIES, QUIZ_QUALIFICATIONS, QUIZ_SCHOLARSHIP_NEEDS, QUIZ_STARTS } from "@/features/profiles/constants/finder-quiz.constants";

import { EMPTY_ANSWERS, type QuizStep } from "../quiz-flow";
import type { FinderQuizView, QuizAnswers } from "../server/finder-quiz";
import { CostGuideList } from "./cost-guide";
import { QuizFields } from "./finder-quiz";
import { RightFit } from "./right-fit";
import { FilterForm, NoCourses, ResultNotes, WhyThisFits } from "./right-fit-parts";

const noop = () => undefined;
const decode = (html: string) => html.replace(/&amp;/g, "&").replace(/&#x27;/g, "'");
const text = (html: string) => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
const fields = (step: QuizStep, answers: Partial<QuizAnswers> = {}, ielts: number | null = null) =>
  decode(renderToStaticMarkup(<QuizFields step={step} answers={{ ...EMPTY_ANSWERS, ...answers }} countries={["GB", "AU"]} ielts={ielts} ieltsText="" fieldError={null} onChange={noop} onIeltsText={noop} onUpdateProfile={noop} />));
const screen = (quiz: FinderQuizView | null) => renderToStaticMarkup(<RightFit quiz={quiz} countries={["GB", "AU"]} ielts={null} savedIds={[]} />);
const done: FinderQuizView = { qualification: "fsc_alevels", result: "AAB", interests: ["business"], budgetBand: "dont_know", scholarshipNeed: "no", englishTest: "not_yet", anyCountry: true, countries: [], priorities: ["placement_year"], preferredStart: "not_sure", completedAt: "2026-12-20T00:00:00.000Z" };

describe("which screen shows", () => {
  it("shows the quiz from question 1 for an empty profile", () => {
    const html = text(screen(null));
    expect(html).toContain("Find my right fit");
    expect(html).toContain("Question 1 of 8");
    expect(html).toContain("Advanced search");
  });

  it("carries on at the first unanswered question", () => {
    expect(text(screen({ ...EMPTY_ANSWERS, qualification: "other", interests: ["health"], completedAt: null }))).toContain("Question 3 of 8");
  });

  it("shows the results once the quiz is finished", () => {
    const html = text(screen(done));
    expect(html).toContain("Your right-fit courses");
    expect(html).toContain("Rated for you");
    expect(html).toContain("Can't rate yet");
    expect(html).toContain("Edit my answers");
    expect(html).toContain("Want help choosing? Book a session with our team.");
    expect(html).not.toContain("Explain these results");
  });
});

describe("quiz questions", () => {
  it("shows every label from the constants file", () => {
    const lists: [QuizStep, Record<string, string>][] = [["qualification", QUIZ_QUALIFICATIONS], ["interests", QUIZ_INTERESTS], ["budget", QUIZ_BUDGET_BANDS], ["scholarship", QUIZ_SCHOLARSHIP_NEEDS], ["english", QUIZ_ENGLISH_TESTS], ["priorities", QUIZ_PRIORITIES], ["start", QUIZ_STARTS]];
    for (const [step, labels] of lists) for (const label of Object.values(labels)) expect(fields(step)).toContain(label);
  });

  it("explains that ratings need a percentage and letter grades are fine", () => {
    const html = fields("qualification");
    expect(html).toContain("ratings need a percentage, for example 78%");
    expect(html).toContain("Letter grades, such as AAB, are fine too");
    expect(html).not.toMatch(/convert|work out/i);
  });

  it("says what the placement year choice does, next to that choice", () => {
    expect(fields("priorities")).toMatch(/Placement year<span[^>]*>We'll only show courses with a placement year\.<\/span>/);
  });

  it("stops at two priorities and says how to change them", () => {
    const html = fields("priorities", { priorities: ["lowest_cost", "big_city"] });
    expect(html.match(/disabled=""/g)).toHaveLength(Object.keys(QUIZ_PRIORITIES).length - 2);
    expect(html).toContain("Untick one to choose another");
  });

  it("uses the profile's IELTS score, or asks for one, only for 'Have a score'", () => {
    expect(fields("english", { englishTest: "not_yet" }, 6.5)).not.toContain("6.5");
    expect(text(fields("english", { englishTest: "have_score" }, 6.5))).toMatch(/IELTS score of 6\.5/);
    expect(fields("english", { englishTest: "have_score" }, 6.5)).toContain("Save and update it on my profile");
    expect(fields("english", { englishTest: "have_score" })).toContain("Overall IELTS score (optional)");
  });
});

describe("cost guide", () => {
  const guide = (countries: Parameters<typeof CostGuideList>[0]["countries"]) => renderToStaticMarkup(<CostGuideList countries={countries} />);
  const uk = { country: "GB", status: "ok", lowPkr: 5_200_000, typicalPkr: 7_400_000, courses: 3120, freeCourses: 0 } as const;
  const none = (country: "US" | "CA" | "AU") => ({ country, status: "not_enough_data", courses: 4 }) as const;

  it("shows rows only for countries with fees, and the others in one line below", () => {
    const html = guide([none("US"), uk, none("CA")]);
    expect(html.match(/<li/g)).toHaveLength(1);
    expect(text(html)).toMatch(/United Kingdom Typically about PKR 74 lakh a year.*We're still collecting fees for: United States, Canada\./);
  });

  it("leaves the line out when every country has fees", () => {
    expect(text(guide([uk]))).not.toContain("still collecting");
  });

  it("says many courses are free before what the others charge, with the semester contribution for Germany", () => {
    const shown = text(guide([{ country: "DE", status: "ok", lowPkr: 500_000, typicalPkr: 2_000_000, courses: 60, freeCourses: 140 }, uk]));
    expect(shown).toMatch(/Germany Most courses have no tuition fee \(140 of the 200 we have fees for\).*Courses that charge: typically about PKR 20 lakh a year.*You still pay a semester contribution to the university\./);
    expect(shown.match(/no tuition fee/g)).toHaveLength(1);
  });

  it("shows no amount when almost every course is free, and never lists that country as still collecting", () => {
    const shown = text(guide([{ country: "DE", status: "no_tuition", courses: 3, freeCourses: 140 }, none("US")]));
    expect(shown).toContain("Most courses have no tuition fee");
    expect(shown).not.toContain("PKR");
    expect(shown).toContain("still collecting fees for: United States.");
  });

  it("mentions a few free courses below the usual cost", () => {
    expect(text(guide([{ country: "FR", status: "ok", lowPkr: 500_000, typicalPkr: 2_000_000, courses: 95, freeCourses: 5 }]))).toMatch(/Typically about PKR 20 lakh a year.*Some courses have no tuition fee \(5 of the 100/);
  });

  it("says so in one line, with no number, when no country has fees", () => {
    for (const html of [guide([none("AU"), none("US")]), guide([])]) {
      expect(html).not.toContain("<li");
      expect(html.match(/<p/g)).toHaveLength(1);
      expect(text(html)).toContain("We're still collecting tuition fees");
      expect(text(html)).not.toMatch(/\d/);
    }
  });
});

describe("results notes", () => {
  const counts = { rated: 0, unrated: 9, safe: 0, target: 0, reach: 0 };
  const notes = (answers: Partial<QuizAnswers>, given = counts) => text(renderToStaticMarkup(<ResultNotes answers={{ ...done, ...answers }} counts={given} filtered={false} onEdit={noop} />));

  it("explains why nothing is rated, with a link to edit answers", () => {
    expect(notes({ priorities: [], result: "AAB" })).toMatch(/need a percentage.*Edit my answers/);
    expect(notes({ priorities: [], result: "78%" })).toMatch(/still missing some details.*Edit my answers/);
    expect(notes({ priorities: [] }, { ...counts, rated: 2 })).toBe("");
  });

  it("shows that the placement year is on, with a link to edit answers", () => {
    expect(notes({ result: "78%" }, { ...counts, rated: 2 })).toMatch(/Placement year is on\..*only showing courses with a placement year\. Edit my answers/);
  });

  it("doesn't offer a placement filter that can't change anything", () => {
    const form = (placementLocked: boolean) => renderToStaticMarkup(<FilterForm draft={{ city: "", maxYears: "", placementYear: false, foundationYear: "", feeMin: "", feeMax: "", fit: "" }} errors={{}} placementLocked={placementLocked} showFit canClear={false} onChange={noop} onApply={noop} onClear={noop} />);
    expect(form(true)).not.toContain("Only courses with a placement year");
    expect(form(false)).toContain("Only courses with a placement year");
    expect(form(false)).toContain("Type the full city name, for example Manchester");
  });

  it("offers to clear a city nothing matches, and the filters", () => {
    const html = text(renderToStaticMarkup(<NoCourses group="rated" counts={{ ...counts, unrated: 0 }} filters={{ city: "Atlantis" }} onClearCity={noop} onClearFilters={noop} onOtherGroup={noop} onEdit={noop} />));
    expect(html).toContain("“Atlantis”");
    expect(html).toContain("Clear the city");
    expect(html).toContain("Clear filters");
  });

  it("lists the reasons under 'Why this fits you'", () => {
    const html = text(renderToStaticMarkup(<WhyThisFits reasons={[{ type: "foundation_route", result: "feature", values: { entryRoute: "includes_foundation" } }]} />));
    expect(html).toMatch(/Why this fits you.*Includes foundation year/);
  });

  it("uses 'How you match' when a reason isn't met", () => {
    const html = text(renderToStaticMarkup(<WhyThisFits reasons={[{ type: "placement_year", result: "feature", values: {} }, { type: "grades", result: "close", values: { studentPercent: 78, minimumPercent: 80 } }]} />));
    expect(html).toMatch(/How you match.*Offers a placement year.*just under/);
    expect(html).not.toContain("Why this fits you");
  });
});
