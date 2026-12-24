import { readFileSync } from "node:fs";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { generateStaticParams } from "@/app/(public)/virtual-internships-for-students/[course]/page";
import { CONTACT } from "@/config/contact";
import { BrowseProgrammes } from "@/features/internships/components/internship-views";
import { llmsText } from "@/lib/seo/llms";
import { jsonLdFaq, jsonLdNodes, visibleFaq, visibleText } from "@/lib/seo/test-helpers";

import { SERVICES } from "../constants/services";
import { INTERNSHIP_COURSES, INTERNSHIP_PRICE, VIRTUAL_INTERNSHIP_FAQ } from "../constants/virtual-internships";
import { AboutPage } from "./about-sections";
import { HomeInternships } from "./home-internships";
import { HomeTools } from "./home-tools";
import { InternshipCourseFromParams, InternshipCoursePage, VirtualInternshipsPage } from "./internship-pages";
import { ServicesPage } from "./services-pages";

vi.mock("@/features/auth/server/join-link", () => ({ getJoinLink: () => ({ href: "/register", label: "Get started", signUpOpen: true }) }));

const main = () => renderToStaticMarkup(<VirtualInternshipsPage />);
const coursePages = INTERNSHIP_COURSES.map((course) => ({ course, html: renderToStaticMarkup(<InternshipCoursePage course={course} />) }));
const plain = (html: string) => visibleText(html).replace(/\s+/g, " ");
const decode = (href: string) => href.replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const headings = (html: string) => [...html.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/g)].map(([, text]) => plain(text).trim());

/** The address of the link with this text. */
function linkHref(html: string, text: string): string {
  const link = [...html.matchAll(/<a ([^>]*)>([\s\S]*?)<\/a>/g)].find(([, , inner]) => inner === text);
  return decode(link?.[1].match(/href="([^"]*)"/)?.[1] ?? "");
}
const whatsapp = (html: string) => new URL(linkHref(html, "Message us on WhatsApp"));

describe("virtual internships main page", () => {
  it("has the approved sections in order", () => {
    expect(headings(main())).toEqual([
      "Virtual internships for students aged 13 to 18",
      "The value of an internship",
      "Programme structure",
      "Areas of interest",
      "Assessment",
      "Student safeguarding",
      "Frequently asked questions",
      "Need help choosing?",
      "Talk to a consultant",
    ]);
  });

  it("shows no price anywhere, including the structured data and the WhatsApp message", () => {
    expect(main()).not.toMatch(/USD|\b120\b|£|\$\d|€|PKR/);
  });

  it("links to every course page", () => {
    expect(INTERNSHIP_COURSES.map((course) => course.slug)).toEqual(["artificial-intelligence", "data-science", "blockchain", "business-entrepreneurship"]);
    for (const course of INTERNSHIP_COURSES) expect(main()).toContain(`href="/virtual-internships-for-students/${course.slug}"`);
  });

  it("keeps the Home / Services / Virtual internships breadcrumb, matching the structured data", () => {
    expect(plain(main().match(/<nav aria-label="Breadcrumb"[\s\S]*?<\/nav>/)?.[0] ?? "").trim()).toBe("Home / Services / Virtual internships");
    const crumbs = jsonLdNodes(main()).find((node) => node["@type"] === "BreadcrumbList") as unknown as { itemListElement: { name: string }[] };
    expect(crumbs.itemListElement.map((item) => item.name)).toEqual(["Home", "Services", "Virtual internships"]);
  });

  it("offers a general WhatsApp message and the contact form", () => {
    expect(whatsapp(main()).searchParams.get("text")).toBe("Hello, I'd like help choosing a virtual internship.\nStudent's first name:\nStudent's age:\nCity:");
    expect(linkHref(main(), "Use the contact form instead")).toBe("/contact?utm_source=virtual-internships&utm_medium=website");
  });
});

describe.each(coursePages)("$course.name course page", ({ course, html }) => {
  it("has the approved sections in order", () => {
    // "At a glance" comes first in the page (and on a phone); on a wide screen it sits beside the brief.
    expect(headings(html)).toEqual([
      course.name,
      "At a glance",
      "Project brief",
      "Learning outcomes",
      "Weekly modules",
      "Tools used",
      "Assessment and certificate",
      "Student safeguarding",
      "Frequently asked questions",
      `Enrol in ${course.name}`,
      `Enrol in ${course.name}`, // the dialog's title
      "Other areas of interest",
    ]);
  });

  it("shows the price exactly once, beside Enrol now", () => {
    expect(INTERNSHIP_PRICE).toBe("120 USD");
    expect(html.match(/120 USD/g)).toHaveLength(1);
    expect(html.match(/USD|120/g)).toHaveLength(2);
    expect(html).toMatch(/120 USD<\/span><button [^>]*>Enrol now<\/button>/);
  });

  it("has four weeks of two classes, with only Week 1 open", () => {
    expect(plain(html).match(/Class \d:/g)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((number) => `Class ${number}:`));
    expect([...html.matchAll(/<details([^>]*)>/g)].map(([, attributes]) => / open=""/.test(attributes)).slice(0, 4)).toEqual([true, false, false, false]);
  });

  it("scrolls from How to enrol to the Enrol section, and names start dates honestly", () => {
    expect(linkHref(html, "How to enrol")).toBe("#enrol");
    expect(html).toMatch(/<section id="enrol"/);
    expect(plain(html)).toContain("Start dates Confirmed by your consultant");
  });

  it("opens WhatsApp with the course name and no price, and the contact form with the course as campaign", () => {
    const url = whatsapp(html);
    expect(`${url.origin}${url.pathname}`).toBe(CONTACT.whatsappHref);
    expect(url.searchParams.get("text")).toBe(`Hello, I'd like to enrol in the ${course.name} virtual internship.\nStudent's first name:\nStudent's age:\nCity:`);
    expect(url.href).not.toMatch(/USD|120|price/i);
    expect(linkHref(html, "Use the contact form instead")).toBe(`/contact?utm_source=virtual-internships&utm_medium=website&utm_campaign=${course.slug}`);
    expect(plain(html)).toContain("Under 18? Please ask a parent or guardian to send this message.");
    expect(html).not.toMatch(/<form|<input/);
  });

  it("links to the three other courses only", () => {
    const others = [...html.matchAll(/href="\/virtual-internships-for-students\/([^"]+)"/g)].map(([, slug]) => slug);
    expect(others).toEqual(INTERNSHIP_COURSES.map((other) => other.slug).filter((slug) => slug !== course.slug));
  });
});

describe("every internship page", () => {
  const pages = [main(), ...coursePages.map(({ html }) => html)];

  it("has a WebPage, breadcrumbs and a FAQPage that matches the visible FAQ, with no offer or price", () => {
    for (const html of pages) {
      expect(jsonLdNodes(html).map((node) => node["@type"])).toEqual(["WebPage", "BreadcrumbList", "FAQPage"]);
      expect(JSON.stringify(jsonLdNodes(html))).not.toMatch(/offer"|"price|USD/i);
      expect(visibleFaq(html)).toEqual(VIRTUAL_INTERNSHIP_FAQ.map(({ question, answer }) => ({ question, answer })));
      expect(jsonLdFaq(html)).toEqual(visibleFaq(html));
    }
  });

  it("has one h1 and a labelled dialog", () => {
    for (const html of pages) {
      expect(html.match(/<h1\b/g)).toHaveLength(1);
      const label = html.match(/<dialog [^>]*aria-labelledby="([^"]+)"/)?.[1];
      expect(html).toContain(`<h2 id="${label}"`);
    }
  });

  it("prerenders the four courses, and an unknown course is not found", async () => {
    expect(generateStaticParams()).toEqual(INTERNSHIP_COURSES.map(({ slug }) => ({ course: slug })));
    for (const course of ["law", "ai", "business", "Data-Science"]) {
      await expect(InternshipCourseFromParams({ params: Promise.resolve({ course }) })).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    }
  });
});

describe("student photos and AI tools", () => {
  it("the AI course uses everyday objects, never a webcam, so it agrees with the safeguarding list", () => {
    const ai = plain(coursePages.find(({ course }) => course.slug === "artificial-intelligence")?.html ?? "");
    expect(ai).toContain("Teach a computer to recognise everyday objects, such as a pen or a cup, then test it.");
    expect(ai).toContain("Completed work: AI in My Day list and your trained AI model");
    for (const html of [main(), ...coursePages.map((page) => page.html)]) {
      expect(plain(html)).toContain("No personal details or photos of students go into AI tools");
      expect(plain(html)).not.toMatch(/webcam/i);
    }
  });
});

describe("internship wording on the rest of the public site", () => {
  it("never says real or partner organisations, or grades 9 to 11, about internships", () => {
    const home = renderToStaticMarkup(<HomeTools />);
    const text = [main(), ...coursePages.map(({ html }) => html), renderToStaticMarkup(<AboutPage />), renderToStaticMarkup(<ServicesPage />), home].map(plain).join(" ");
    expect(`${text} ${llmsText()} ${readFileSync("public/llms.txt", "utf8")}`).not.toMatch(/real organi[sz]ations|partner organi[sz]ations/i);
    expect([main(), ...coursePages.map(({ html }) => html)].map(plain).join(" ")).not.toMatch(/grades 9/i);
  });

  it("uses the approved sentences on the services page and the home page", () => {
    expect(SERVICES.find((service) => service.id === "virtual-internships")?.text).toBe(
      "Supervised, project-based internships for students aged 13 to 18, run online by our mentors. Students complete a project in four weeks and receive a certificate.",
    );
  });
});

describe("the four courses on the home page and the student Internships tab (owner, 24 Dec 2026)", () => {
  const home = () => renderToStaticMarkup(<HomeInternships />);
  const tab = () => renderToStaticMarkup(<BrowseProgrammes programmes={[]} anyOpen={false} />);

  it("both show every course's name and tagline, linked to its page, with no price", () => {
    for (const html of [home(), tab()]) {
      expect(plain(html)).toContain("Four-week, online, mentor-supervised projects for ages 13 to 18, with a certificate.");
      for (const course of INTERNSHIP_COURSES) {
        expect(linkHref(html, course.name)).toBe(`/virtual-internships-for-students/${course.slug}`);
        expect(plain(html)).toContain(course.tagline);
      }
      expect(html).not.toMatch(/USD|\b120\b|£|\$\d|€|PKR/);
    }
  });

  it("the home page has one button to the main page, and its tools card goes there too", () => {
    expect(linkHref(home(), "See our virtual internships")).toBe("/virtual-internships-for-students");
    expect(home().match(/<a /g)).toHaveLength(5);
    const links = [...renderToStaticMarkup(<HomeTools />).matchAll(/<a [^>]*href="([^"]*)"/g)].map(([, href]) => href);
    expect(links).toEqual(["/virtual-internships-for-students"]);
  });

  it("the tab keeps the programme list and filters while anything is open", () => {
    const html = renderToStaticMarkup(<BrowseProgrammes programmes={[]} anyOpen field="it" />);
    expect(html).toContain("Open programmes");
    expect(html).toContain("No open programmes");
    expect(html).toContain('name="maxWeeks"');
    expect(html).not.toContain("/virtual-internships-for-students");
  });
});
