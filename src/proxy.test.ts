import { readdirSync } from "node:fs";

import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DESTINATIONS } from "./features/destinations/data/destinations";
import { TAG_DEFINITIONS } from "./features/destinations/data/tags";
import { allDestinations, bestForHref, destinationHref, eligibleTags } from "./features/destinations/lib";
import { isSignedInArea, proxy } from "./proxy";

describe("QA #35: signed-out visitors keep the page they wanted", () => {
  it("covers every student portal section", () => {
    const sections = readdirSync("src/app/(portal)", { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => `/${entry.name}`);
    expect(sections.filter((section) => !isSignedInArea(section))).toEqual([]);
  });

  it("leaves public pages alone", () => {
    for (const path of ["/", "/about", "/study-in/uk", "/login", "/guides/x", "/dashboards-are-public-name"]) expect(isSignedInArea(path)).toBe(false);
  });

  it("sends a signed-out visitor to log in with the page as next", async () => {
    const response = await proxy(new NextRequest("https://theadmissionarchitect.com/university-finder?country=GB"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://theadmissionarchitect.com/login?next=%2Funiversity-finder%3Fcountry%3DGB");
  });

  it("lets a request with a session cookie through to the page's own check", async () => {
    const response = await proxy(new NextRequest("https://theadmissionarchitect.com/dashboard", { headers: { cookie: "aa.session_token=abc.def" } }));
    expect(response.headers.get("location")).toBeNull();
  });
});

describe("the practice test pages", () => {
  const rewrite = async (path: string) => (await proxy(new NextRequest(`https://theadmissionarchitect.com${path}`))).headers.get("x-middleware-rewrite");

  it("are public, with their share images", async () => {
    for (const path of ["/practice-tests", "/practice-tests/ielts", "/practice-tests/lnat", "/practice-tests/opengraph-image", "/practice-tests/sat/opengraph-image"]) {
      expect(isSignedInArea(path), path).toBe(false);
      expect(await rewrite(path), path).toBeNull();
    }
  });

  it("give a real 404 for an exam we don't have", async () => {
    for (const path of ["/practice-tests/toefl", "/practice-tests/IELTS", "/practice-tests/sat/extra"]) expect(await rewrite(path), path).toBe("https://theadmissionarchitect.com/practice-tests/unknown/not-found");
  });
});

describe("decision #9: the staging password runs before the login redirect", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("asks for the staging password before revealing that a page needs login", async () => {
    vi.stubEnv("STAGING_PASSWORD", "correct-horse-battery");
    const response = await proxy(new NextRequest("https://staging.example.com/dashboard"));
    expect(response.status).toBe(401);
    expect(response.headers.get("location")).toBeNull();
  });

  it("with the right password, still sends a signed-out visitor to log in", async () => {
    vi.stubEnv("STAGING_PASSWORD", "correct-horse-battery");
    const authorization = `Basic ${btoa("staff:correct-horse-battery")}`;
    const response = await proxy(new NextRequest("https://staging.example.com/dashboard", { headers: { authorization } }));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://staging.example.com/login?next=%2Fdashboard");
  });
});

describe("unknown virtual internship courses get a real 404", () => {
  afterEach(() => vi.unstubAllEnvs());
  const rewrite = async (path: string) => (await proxy(new NextRequest(`https://theadmissionarchitect.com${path}`))).headers.get("x-middleware-rewrite");

  it("sends an unknown course to an address with no route", async () => {
    for (const course of ["law", "business", "Data-Science"]) {
      expect(await rewrite(`/virtual-internships-for-students/${course}`)).toBe("https://theadmissionarchitect.com/virtual-internships-for-students/unknown/not-found");
    }
  });

  it("leaves the main page, the four courses and other pages alone", async () => {
    const courses = ["artificial-intelligence", "data-science", "blockchain", "business-entrepreneurship"].map((course) => `/virtual-internships-for-students/${course}`);
    for (const path of ["/virtual-internships-for-students", ...courses, "/study-in/uk"]) expect(await rewrite(path), path).toBeNull();
  });

  it("still asks for the staging password first", async () => {
    vi.stubEnv("STAGING_PASSWORD", "correct-horse-battery");
    expect((await proxy(new NextRequest("https://staging.example.com/virtual-internships-for-students/law"))).status).toBe(401);
  });
});

describe("destination pages get a real 404 only when they don't exist", () => {
  const visit = async (path: string) => (await proxy(new NextRequest(`https://theadmissionarchitect.com${path}`))).headers;
  const rewrite = async (path: string) => (await visit(path)).get("x-middleware-rewrite");
  const NOT_FOUND = "https://theadmissionarchitect.com/study-in/unknown/not-found";

  it("lets every published destination and every eligible shortlist through", async () => {
    const pages = ["/study-in", ...allDestinations().map(({ slug }) => destinationHref(slug)), ...eligibleTags().map(({ tag }) => bestForHref(tag))];
    expect(pages.length).toBeGreaterThan(8);
    for (const page of pages) {
      for (const path of [page, `${page}?utm_source=newsletter&utm_medium=email`]) {
        expect(await rewrite(path), path).toBeNull();
        expect((await visit(path)).get("location"), path).toBeNull();
        expect((await visit(path)).get("x-middleware-next"), path).toBe("1");
      }
    }
  });

  it("refuses made-up countries and every draft", async () => {
    const drafts = DESTINATIONS.filter((destination) => !destination.published).map(({ slug }) => slug);
    expect(drafts).toContain("germany");
    for (const slug of [...drafts, "narnia", "UK", "__proto__", "uk/extra"]) expect(await rewrite(`/study-in/${slug}`), slug).toBe(NOT_FOUND);
    expect(await rewrite("/study-in/narnia?utm_source=x")).toBe(NOT_FOUND);
  });

  it("refuses made-up shortlists, those with too few countries, and /study-in/best-for itself", async () => {
    const eligible = eligibleTags().map(({ tag }) => tag);
    const thin = TAG_DEFINITIONS.map(({ tag }) => tag).filter((tag) => !eligible.includes(tag));
    for (const path of [...thin.map((tag) => `/${tag}`), "/xyz", "/low-tuition/extra", ""]) expect(await rewrite(`/study-in/best-for${path}`), path).toBe(NOT_FOUND);
  });
});

describe("guides and insights", () => {
  const rewrite = async (path: string) => (await proxy(new NextRequest(`https://theadmissionarchitect.com${path}`))).headers.get("x-middleware-rewrite");

  it.each(["/guides", "/insights"])("%s refuses an address no article could have", async (section) => {
    for (const slug of ["Made-Up", "a_b", "two--hyphens", "-x", "a%20b", "real-slug/extra", "a".repeat(101)]) expect(await rewrite(`${section}/${slug}`), slug).toBe(`https://theadmissionarchitect.com${section}/unknown/not-found`);
  });

  it.each(["/guides", "/insights"])("%s leaves every well-formed address to the page, so a live article is never refused", async (section) => {
    for (const path of ["", "/uk-student-visa-step-by-step", "/2-year-ba-bsc-pakistan-uk-masters", "/made-up", "/x?utm_source=newsletter", `/${"a".repeat(100)}`]) expect(await rewrite(`${section}${path}`), path).toBeNull();
  });
});

describe("R150: a form sent before the page's JavaScript loads just reloads the page", () => {
  const FORM = "application/x-www-form-urlencoded";
  const post = (url: string, headers: Record<string, string> = {}) =>
    proxy(new NextRequest(url, { method: "POST", body: "email=a%40example.com&password=not-a-real-one", headers: { "content-type": FORM, ...headers } }));

  it("loads the same page again with GET, with none of the fields in the address", async () => {
    const response = await post("https://theadmissionarchitect.com/login?next=%2Fprofile");
    expect(response.status).toBe(303); // 303, not 307: the browser must drop the fields, not send them again.
    expect(response.headers.get("location")).toBe("https://theadmissionarchitect.com/login?next=%2Fprofile");
  });

  it("does the same on signed-in pages, whether or not the session is still there", async () => {
    for (const headers of [{}, { cookie: "aa.session_token=abc.def" }] as Record<string, string>[]) {
      const response = await post("https://theadmissionarchitect.com/settings", headers);
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("https://theadmissionarchitect.com/settings");
    }
  });

  it("never redirects to another site", async () => {
    const response = await post("https://theadmissionarchitect.com//evil.example/login");
    expect(new URL(response.headers.get("location")!).host).toBe("theadmissionarchitect.com");
  });

  it("leaves API routes (webhooks, one-click unsubscribe), Server Actions and normal visits alone", async () => {
    const untouched = [
      await post("https://theadmissionarchitect.com/api/v1/leads/unsubscribe?token=t"),
      await post("https://theadmissionarchitect.com/api/v1/payments/webhooks/sandbox"),
      await post("https://theadmissionarchitect.com/login", { "next-action": "abc" }),
      await post("https://theadmissionarchitect.com/login", { "content-type": "multipart/form-data; boundary=x" }),
      await proxy(new NextRequest("https://theadmissionarchitect.com/login")),
    ];
    for (const response of untouched) expect(response.headers.get("location")).toBeNull();
  });

  it("still asks for the staging password first", async () => {
    vi.stubEnv("STAGING_PASSWORD", "correct-horse-battery");
    expect((await post("https://staging.example.com/login")).status).toBe(401);
    vi.unstubAllEnvs();
  });
});
