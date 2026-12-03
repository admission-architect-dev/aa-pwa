import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { JoinLink } from "@/features/auth/server/join-link";

import { HomeCallToAction } from "./home-call-to-action";
import { HomeDestinations } from "./home-destinations";
import { HomeFaq } from "./home-faq";
import { HomeHero } from "./home-hero";
import { HomeHowItWorks } from "./home-how-it-works";
import { HomeMadeForYou } from "./home-made-for-you";
import { HomeMentors } from "./home-mentors";
import { HomeServices } from "./home-services";
import { HomeTools } from "./home-tools";

const OPEN: JoinLink = { href: "/register", label: "Get started", signUpOpen: true };
const CLOSED: JoinLink = { href: "/#waitlist", label: "Join the waitlist", signUpOpen: false };
let join: JoinLink = OPEN;

vi.mock("@/features/auth/server/join-link", () => ({ getJoinLink: () => join }));

beforeEach(() => {
  join = OPEN;
});

const render = (node: React.ReactNode) => renderToStaticMarkup(node);

describe("home page sections (A-Home)", () => {
  it("hero has the approved headline and is the page's only h1", () => {
    const all = [HomeHero, HomeMadeForYou, HomeDestinations, HomeHowItWorks, HomeTools, HomeMentors, HomeServices, HomeFaq, HomeCallToAction]
      .map((Section) => render(<Section />))
      .join("");
    expect(all.match(/<h1\b/g)).toHaveLength(1);
    expect(render(<HomeHero />)).toContain("Your study-abroad plan, built with experts.".replace("study-abroad", '<span class="whitespace-nowrap">study-abroad</span>'));
  });

  it("never breaks the headline at the hyphen in study-abroad", () => {
    expect(render(<HomeHero />)).toMatch(/<span class="whitespace-nowrap">study-abroad<\/span>/);
  });

  it("while sign-up is open, the hero and final call to action start a plan at /register", () => {
    for (const html of [render(<HomeHero />), render(<HomeCallToAction />)]) {
      expect(html).toMatch(/<a [^>]*href="\/register"[^>]*>Start your plan, free<\/a>/);
    }
  });

  it("while sign-up is closed, the hero sends people to the waitlist and no button offers sign-up", () => {
    join = CLOSED;
    const hero = render(<HomeHero />);
    expect(hero).toMatch(/<a [^>]*href="\/#waitlist"[^>]*>Join the waitlist<\/a>/);
    const cta = render(<HomeCallToAction />);
    expect(cta).toContain('href="/contact"');
    for (const html of [hero, cta]) {
      expect(html).not.toContain("/register");
      expect(html).not.toContain("Start your plan");
    }
  });

  it("describes mentors by their admissions experience, never as having studied abroad (owner, 2026-12-03)", () => {
    expect(render(<HomeHero />)).toContain("mentors who know international admissions");
    expect(render(<HomeMentors />)).toContain("Mentors with real experience of international admissions, so the advice is practical and current.");
    const all = [HomeHero, HomeMadeForYou, HomeDestinations, HomeHowItWorks, HomeTools, HomeMentors, HomeServices, HomeFaq, HomeCallToAction]
      .map((Section) => render(<Section />))
      .join("");
    expect(all).not.toMatch(/studied abroad|done it before|been there|walked the path|students helping students/i);
  });

  it("uses the approved mentor heading and card title (owner, 2026-12-03)", () => {
    const html = render(<HomeMentors />);
    expect(html).toContain("Mentors who know the path you&#x27;re on.");
    expect(html).toContain("Real admissions experience");
  });

  it("keeps price placeholders visible instead of inventing prices", () => {
    expect(render(<HomeServices />).match(/\[PRICE\]/g)).toHaveLength(2);
  });

  it("keeps the testimonial as a placeholder", () => {
    const html = render(<HomeMentors />);
    expect(html).toContain("[A real student or mentor quote goes here, shared with permission.]");
    expect(html).toContain("[Name]");
  });

  it("has the five FAQ questions as native disclosure widgets", () => {
    expect(render(<HomeFaq />).match(/<details\b/g)).toHaveLength(5);
  });

  it("links each of the five postcards to its destination page", () => {
    const html = render(<HomeDestinations />);
    for (const [slug, name] of [["uk", "the UK"], ["usa", "the USA"], ["canada", "Canada"], ["australia", "Australia"], ["europe", "Europe"]]) {
      expect(html).toMatch(new RegExp(`<a [^>]*href="/study-in/${slug}"[^>]*>.*?Study in ${name}.*?</a>`));
    }
    expect(html.match(/<a /g)).toHaveLength(5);
    expect(html).not.toContain('href="#"');
  });

  it("renders the live free-tools block inside the tools section", () => {
    expect(render(<HomeTools><p>free tools here</p></HomeTools>)).toContain("free tools here");
  });

  it("never links to a placeholder", () => {
    const all = [HomeHero, HomeMadeForYou, HomeHowItWorks, HomeServices, HomeFaq, HomeCallToAction].map((Section) => render(<Section />)).join("");
    expect(all).not.toContain('href="#"');
  });
});
