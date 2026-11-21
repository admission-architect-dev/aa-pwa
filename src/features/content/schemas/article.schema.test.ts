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
  authorName: "Admission Architect team",
};

describe("CMS-01 article rules", () => {
  it("trims and normalises", () => {
    expect(saveArticleSchema.parse(valid)).toMatchObject({ title: "Fake title", countryTags: ["GB"] });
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
