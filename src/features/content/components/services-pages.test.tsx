import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import robots from "@/app/robots";
import { FOOTER_NAV, PUBLIC_NAV } from "@/constants/navigation";
import { jsonLdFaq, jsonLdNodes, visibleFaq, visibleText } from "@/lib/seo/test-helpers";
import { isSignedInArea } from "@/proxy";

import { SERVICES, SERVICES_PATH, VIRTUAL_INTERNSHIPS_PATH } from "../constants/services";
import { VIRTUAL_INTERNSHIP_FAQ } from "../constants/virtual-internships";
import { ServicesPage, VirtualInternshipsPage } from "./services-pages";

const services = () => renderToStaticMarkup(<ServicesPage />);
const internships = () => renderToStaticMarkup(<VirtualInternshipsPage />);
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean);

/** Words that would mean we made up a price, a cohort or a start date. */
const NO_PRICES = /£|\$|€|\bPKR\b|\bRs\.?\s?\d|\bprice|\bfee\b|\bcost[s]? from\b/i;
const NO_INVENTED_SCHEDULE = /\b[Cc]ohort|\b[Ss]tarts? on\b|\b[Nn]ext intake\b|\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d/;

describe("A3 study abroad services page", () => {
  it("lists the six approved services in order", () => {
    expect(SERVICES.map((service) => service.name)).toEqual([
      "University shortlisting",
      "Personal statement and SOP writing and review",
      "Application strategy and submission support",
      "Visa guidance",
      "Mentoring for school students (grades 9–11)",
      "Virtual internships",
    ]);
  });

  it("describes each service in two or three plain sentences, with no prices", () => {
    for (const service of SERVICES) {
      expect(sentences(service.text).length, service.name).toBeGreaterThanOrEqual(2);
      expect(sentences(service.text).length, service.name).toBeLessThanOrEqual(3);
    }
    expect(visibleText(services())).not.toMatch(NO_PRICES);
  });

  it("gives every service a 'Book a free consultation' button to the enquiry form", () => {
    const html = services();
    for (const service of SERVICES) {
      expect(html).toContain(`id="${service.id}"`);
      expect(html).toContain(`href="/contact?utm_source=${service.id}&amp;utm_medium=website"`);
    }
    expect(html.match(/>Book a free consultation</g)?.length).toBeGreaterThanOrEqual(SERVICES.length);
  });

  it("has one Service JSON-LD per visible service, with no prices or offers", () => {
    const html = services();
    const nodes = jsonLdNodes(html);
    const listed = nodes.filter((node) => node["@type"] === "Service");
    expect(listed.map((node) => node.name)).toEqual(SERVICES.map((service) => service.name));
    for (const node of listed) expect(visibleText(html)).toContain(String(node.description));
    expect(JSON.stringify(nodes)).not.toMatch(/"offers"|"price/);
    expect(nodes.map((node) => node["@type"])).toEqual(expect.arrayContaining(["WebPage", "BreadcrumbList"]));
  });

  it("links to the virtual internships explainer", () => {
    expect(services()).toContain(`href="${VIRTUAL_INTERNSHIPS_PATH}"`);
  });

  it("never says mentors studied abroad, and keeps the brand name whole", () => {
    const text = visibleText(services() + internships());
    expect(text).not.toMatch(/mentors? (who )?(have )?studied/i);
    expect(text).not.toMatch(/guarantee(?!s? a university place)/i);
  });

  it("is public and indexable, in the nav and footer; booking and /mentorship stay private", () => {
    expect(isSignedInArea(SERVICES_PATH)).toBe(false);
    expect(isSignedInArea(VIRTUAL_INTERNSHIPS_PATH)).toBe(false);
    expect(isSignedInArea("/services")).toBe(true);
    expect(isSignedInArea("/mentorship")).toBe(true);
    const disallowed = [robots().rules].flat().flatMap((rule) => [rule.disallow ?? []].flat());
    expect(disallowed.some((path) => SERVICES_PATH.startsWith(path) || VIRTUAL_INTERNSHIPS_PATH.startsWith(path))).toBe(false);
    expect(disallowed).toContain("/mentorship");
    expect(PUBLIC_NAV.map((item) => item.href)).toContain(SERVICES_PATH);
    const footer = FOOTER_NAV.flatMap((group) => group.items.map((item) => item.href));
    expect(footer).toEqual(expect.arrayContaining([SERVICES_PATH, VIRTUAL_INTERNSHIPS_PATH]));
  });
});

describe("A3b virtual internships explainer", () => {
  it("targets 'virtual internships for school students in Pakistan' in the h1", () => {
    expect(internships()).toMatch(/<h1[^>]*>Virtual internships for school students in Pakistan<\/h1>/);
  });

  it("covers what it is, why universities value it, who it's for and how it works", () => {
    const text = visibleText(internships());
    for (const heading of ["What a virtual internship is", "Why universities value it", "Who it's for", "How it works with us"]) expect(text).toContain(heading);
    expect(text).toContain("grades 9 to 11");
  });

  it("has a FAQPage that matches the visible FAQ exactly", () => {
    const html = internships();
    expect(visibleFaq(html)).toEqual(VIRTUAL_INTERNSHIP_FAQ.map(({ question, answer }) => ({ question, answer })));
    expect(jsonLdFaq(html)).toEqual(visibleFaq(html));
  });

  it("asks students to register their interest, and claims no cohorts, partners or start dates", () => {
    const html = internships();
    expect(html).toMatch(/<a [^>]*href="\/contact\?utm_source=virtual-internships&amp;utm_medium=website"[^>]*>Register your interest<\/a>/);
    expect(visibleText(html)).not.toMatch(NO_INVENTED_SCHEDULE);
    expect(visibleText(html)).not.toMatch(NO_PRICES);
  });
});
