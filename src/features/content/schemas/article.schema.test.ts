import { describe, expect, it } from "vitest";

import { saveArticleSchema, slugSchema, stripHtmlFromMarkdown } from "./article.schema";

const valid = {
  articleId: "01a1fcf5-c4ce-738b-8b05-0c068215dc16",
  expectedRevision: 1,
  slug: "fake-article",
  title: "  Fake title ",
  summary: "Fake summary",
  body: "Fake body",
  countryTags: ["gb"],
  seoTitle: "",
  seoDescription: "",
  reviewDate: "2027-01-01",
  authorId: "haider",
  reviewedBy: "",
  faq: [],
  relatedTool: "",
  relatedDestination: "",
  stage: "",
};

describe("CMS-01 article rules", () => {
  it("trims and normalises", () => {
    expect(saveArticleSchema.parse(valid)).toMatchObject({ title: "Fake title", countryTags: ["GB"] });
  });

  it("accepts the related pickers, a reviewer and FAQ items, stripping HTML from them", () => {
    const parsed = saveArticleSchema.parse({
      ...valid,
      reviewedBy: " A Reviewer ",
      faq: [{ question: "<b>Do I need IELTS?</b>", answer: "Most universities ask for an English test." }],
      relatedTool: "cost-calculator",
      relatedDestination: "uk",
      stage: "early-planning",
    });
    expect(parsed).toMatchObject({ reviewedBy: "A Reviewer", relatedTool: "cost-calculator", relatedDestination: "uk", stage: "early-planning" });
    expect(parsed.faq).toEqual([{ question: "Do I need IELTS?", answer: "Most universities ask for an English test." }]);
  });

  it.each(["UPPER", "a b", "../secret", "a/b", "-a", "a-", "a--b", "a.b", "", "x".repeat(101)])("refuses the slug %j", (slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(false);
  });

  it.each([
    ["title", "x".repeat(121)],
    ["summary", "x".repeat(301)],
    ["body", "x".repeat(100_001)],
    ["seoTitle", "x".repeat(71)],
    ["seoDescription", "x".repeat(161)],
    ["reviewDate", "soon"],
    ["countryTags", ["Pakistan"]],
    ["authorId", "someone-else"],
    ["reviewedBy", "x".repeat(101)],
    ["faq", Array.from({ length: 11 }, () => ({ question: "Q?", answer: "A." }))],
    ["faq", [{ question: "", answer: "An answer" }]],
    ["faq", [{ question: "x".repeat(201), answer: "An answer" }]],
    ["faq", [{ question: "A question?", answer: "x".repeat(1001) }]],
    ["relatedTool", "a-tool-we-don't-have"],
    ["relatedDestination", "atlantis"],
    ["stage", "someday"],
  ])("refuses %s over its limit", (field, value) => {
    expect(saveArticleSchema.safeParse({ ...valid, [field]: value }).success).toBe(false);
  });

  it("never deletes the text after an unclosed tag or comment", () => {
    expect(stripHtmlFromMarkdown("Replace <template> with your name.\n\nThe rest of the article.")).toBe("Replace  with your name.\n\nThe rest of the article.");
    expect(stripHtmlFromMarkdown("Before <script>after")).toBe("Before after");
    expect(stripHtmlFromMarkdown("Before <!-- after")).toBe("Before  after");
  });

  it("removes HTML from the body but keeps Markdown", () => {
    expect(stripHtmlFromMarkdown("Hi<script>alert(1)</script> there")).toBe("Hi there");
    expect(stripHtmlFromMarkdown("A <iframe src=x></iframe>B <img src=x onerror=alert(1)>C")).toBe("A B C");
    expect(stripHtmlFromMarkdown("<scr<b>ipt>alert(1)</scr</b>ipt>")).not.toMatch(/<\/?script/i);
    expect(stripHtmlFromMarkdown("<!-- hidden -->Shown")).toBe("Shown");
    const markdown = "# Title\n\n- item\n\n[link](https://example.com) and <https://example.com>\n\nIELTS <7 > 5";
    expect(stripHtmlFromMarkdown(markdown)).toBe(markdown);
  });
});
