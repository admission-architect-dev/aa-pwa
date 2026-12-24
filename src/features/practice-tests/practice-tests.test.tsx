import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const live = vi.hoisted(() => ({ test: null as null | { id: string; label: string | null }, down: false }));
vi.mock("./server", () => ({
  liveFreeTest: async () => {
    if (live.down) throw new Error("database down");
    return live.test;
  },
}));
vi.mock("next/server", () => ({ connection: async () => undefined, NextResponse: {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }), usePathname: () => "/practice-tests/sat", unstable_rethrow: () => undefined }));

import { NavMenu } from "@/components/navigation/nav-menu";
import { PUBLIC_NAV } from "@/constants/navigation";

import { ExamPage, JOIN_IELTS_PREP_HREF, PracticeTestsList, StartOrSoon } from "./components/exam-pages";
import { examPage, officialPractice, studyPlan } from "./content";
import { EXAM_MENU, EXAM_SLUGS } from "./exams";

const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

afterEach(() => {
  live.test = null;
  live.down = false;
});

describe("the six public exam pages", () => {
  it("the menu's short names match the page text", () => {
    for (const { slug, name, line } of EXAM_MENU) expect(examPage(slug)).toMatchObject({ name, menuLine: line });
  });

  it.each(EXAM_SLUGS)("%s: page text, study plan, official practice and the AI tutor, with no price or promise", (slug) => {
    const html = renderToStaticMarkup(<ExamPage slug={slug} />);
    const text = words(html);
    const page = examPage(slug);
    const plan = studyPlan(slug);
    for (const part of [page.intro, page.usedFor, page.goodToKnow, plan.title, ...plan.weeks.map((week) => week.goal)]) expect(text).toContain(part);
    expect(html).toContain(officialPractice(slug).href);
    expect(html).toContain(`/test-prep?exam=${slug.toUpperCase()}`);
    expect(text).not.toMatch(/full mock|live class|class size|tutor hours|\bRs\.?\s?\d|PKR|£|\$|guarantee/i);
  });

  it("only IELTS has Join IELTS Prep, the free Reading test and Speaking practice", () => {
    for (const slug of EXAM_SLUGS) {
      const html = renderToStaticMarkup(<ExamPage slug={slug} />);
      for (const part of ["Join IELTS Prep", 'href="/ielts-sample"', 'href="/speaking"']) expect(html.includes(part), `${slug} ${part}`).toBe(slug === "ielts");
    }
    expect(decodeURIComponent(JOIN_IELTS_PREP_HREF)).toBe("https://wa.me/923397114725?text=Hello, I'd like to join IELTS Prep. Please tell me how it works.");
  });

  it("a published test shows the start button; otherwise, or when we can't check, Coming soon", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(words(renderToStaticMarkup(await StartOrSoon({ slug: "sat" })))).toContain("Coming soon");
    live.down = true;
    expect(words(renderToStaticMarkup(await StartOrSoon({ slug: "sat" })))).toContain("Coming soon");
    live.down = false;
    live.test = { id: "form-1", label: "Beta: not yet checked by a qualified teacher" };
    const html = renderToStaticMarkup(await StartOrSoon({ slug: "sat" }));
    expect(html).toMatch(/href="\/mock-tests\/form-1"[^>]*>Start free practice test/);
    expect(html).toContain("Beta: not yet checked");
  });

  it("the list page links to all six and to the free Reading test", () => {
    const html = renderToStaticMarkup(<PracticeTestsList />);
    for (const slug of EXAM_SLUGS) expect(html).toContain(`href="/practice-tests/${slug}"`);
    expect(html).toContain('href="/ielts-sample"');
  });
});

describe("the Practice tests menu", () => {
  it("is a button that says whether its list is open, with the six exams and the list page", () => {
    const item = PUBLIC_NAV.find((entry) => entry.menu)!;
    expect(item).toMatchObject({ label: "Practice tests", href: "/practice-tests" });
    expect(item.menu?.map((link) => link.href)).toEqual([...EXAM_SLUGS.map((slug) => `/practice-tests/${slug}`), "/practice-tests"]);
    const html = renderToStaticMarkup(<NavMenu item={item} className="" activeClassName="active" />);
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*aria-controls=/);
    expect(html).toMatch(/aria-current="page"[^>]*href="\/practice-tests\/sat"|href="\/practice-tests\/sat"[^>]*aria-current="page"/);
  });
});
