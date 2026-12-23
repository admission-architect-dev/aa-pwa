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
import { DESTINATIONS } from "@/features/destinations/data/destinations";

/** Only published destinations have a page; drafts are tested in data/destinations.test.ts. */
const LIVE = DESTINATIONS.filter((destination) => destination.published);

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

  it("while sign-up is open, the hero and final call to action say Start now and go to /register", () => {
    for (const html of [render(<HomeHero />), render(<HomeCallToAction />)]) {
      expect(html).toMatch(/<a [^>]*href="\/register"[^>]*>Start now<\/a>/);
      expect(html).not.toContain("Start your plan");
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
      expect(html).not.toContain("Start now");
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

  it("says services are priced after the consultation, with no invented prices", () => {
    const html = render(<HomeServices />);
    expect(html.match(/Priced for you after your consultation\./g)).toHaveLength(2);
    expect(html).not.toMatch(/\[PRICE\]|PKR|Rs\.?\s?\d|\$\d|£\d/);
  });

  it("shows the team promise with the logo emblem on a white circle with a gold ring", () => {
    const html = render(<HomeMentors />);
    expect(html).toContain("Every student deserves to know exactly where they stand and what to do next. That&#x27;s the promise behind everything we build.");
    expect(html).toContain("The Admission Architect team");
    expect(html).toContain("Building futures, together.");
    expect(html).toMatch(/<span class="[^"]*bg-white[^"]*ring-\[#CFA96E\][^"]*"><img [^>]*src="[^"]*logo-emblem[^"]*"/);
    expect(html.replace(/<[^>]+>/g, " ")).not.toMatch(/\[[^\]]*\]/);
  });

  it("shows the real finder examples", () => {
    const html = render(<HomeTools><p /></HomeTools>);
    // No full mock tests yet, so none are promised (owner, 24 Dec 2026).
    expect(html).toContain("Speaking practice and an AI tutor, with estimated scores and feedback.");
    expect(html).not.toMatch(/mock test/i);
    expect(html).toContain("UK · MSc Data Science");
    expect(html).toContain("Canada · MSc Business Analytics");
    expect(html).not.toContain("[University");
  });

  it("has six FAQ questions as native disclosure widgets, including the price question, with no placeholders", () => {
    const html = render(<HomeFaq />);
    expect(html.match(/<details\b/g)).toHaveLength(6);
    expect(html).toContain("How much do your services cost?");
    expect(html).toContain("After your consultation we&#x27;ll give you a clear price, with no obligation.");
    expect(html).not.toContain("free consultation");
    // Visible text only: the FAQPage JSON-LD legitimately contains arrays.
    expect(html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")).not.toMatch(/\[[^\]]*\]/);
  });

  it("links one postcard per destination to its page, plus the comparison hub", () => {
    const html = render(<HomeDestinations />);
    for (const destination of LIVE) {
      expect(html).toMatch(new RegExp(`<a [^>]*href="/study-in/${destination.slug}"[^>]*>.*?${destination.title}.*?</a>`));
    }
    expect(html).toMatch(/<a [^>]*href="\/study-in"[^>]*>Compare destinations side by side<\/a>/);
    expect(html.match(/<a /g)).toHaveLength(LIVE.length + 1);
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
