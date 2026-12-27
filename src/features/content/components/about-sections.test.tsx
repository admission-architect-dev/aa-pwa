import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { JoinLink } from "@/features/auth/server/join-link";

import { visibleText } from "@/lib/seo/test-helpers";

import { FOUNDER } from "../constants/founder";
import { AboutPage } from "./about-sections";

const OPEN: JoinLink = { href: "/register", label: "Get started", signUpOpen: true };
const CLOSED: JoinLink = { href: "/#waitlist", label: "Join the waitlist", signUpOpen: false };
let join: JoinLink = OPEN;
vi.mock("@/features/auth/server/join-link", () => ({ getJoinLink: () => join }));

beforeEach(() => {
  join = OPEN;
});

const html = () => renderToStaticMarkup(<AboutPage />);
const text = () => html().replace(/<[^>]+>/g, " ");

describe("About us (Public-About)", () => {
  it("has one h1 with the approved headline", () => {
    expect(html().match(/<h1\b/g)).toHaveLength(1);
    expect(html()).toMatch(/<h1[^>]*>We&#x27;re building the path to studying abroad that we wish we&#x27;d had\.<\/h1>/);
  });

  it("shows the four 'What we do' cards and the four values", () => {
    for (const title of ["Guidance, made personal", "AI that knows its limits", "Test preparation", "Virtual internships"]) expect(html()).toContain(title);
    expect(html()).toContain("IELTS Speaking practice and an AI tutor, with instant, estimated feedback.");
    expect(html()).not.toMatch(/mock test/i);
    for (const value of ["Student first", "Honest by design", "Safe for everyone", "Access for all"]) expect(html()).toContain(value);
  });

  it("describes mentors by admissions experience, never as having studied abroad", () => {
    expect(text()).toContain("Our mentors have real experience of international admissions");
    expect(text()).not.toMatch(/studied abroad|done it before|been there/i);
  });

  it("says our own mentors run the internships, never partner or real organisations", () => {
    expect(text().replace(/\s+/g, " ")).toContain(
      "Our mentors have real experience of international admissions. Students can also join supervised online projects that they can write about in their applications.",
    );
    expect(text()).not.toMatch(/partner organisations|real organisations/i);
  });

  it("doesn't announce live sessions under 'Where we're going'", () => {
    expect(text()).toContain("More destinations, languages and tests.");
    expect(text()).not.toMatch(/live,? interactive|live sessions/i);
  });

  it("has no placeholders or placeholder links", () => {
    expect(text()).not.toMatch(/[[\]]/);
    expect(html()).not.toContain('href="#"');
  });

  it("join button follows sign-up status; Know more goes to /contact", () => {
    expect(html()).toMatch(/<a [^>]*href="\/register"[^>]*>Start now<\/a>/);
    expect(html()).toMatch(/<a [^>]*href="\/contact"[^>]*>Know more<\/a>/);
    expect(text()).toContain("Start now, or talk to us about partnering, mentoring or joining the team.");
    expect(text()).toContain("A world where no student&#x27;s potential is lost to admissions guesswork.");
    expect(text()).toContain("To give students the clarity, intelligent tools, and dedicated mentorship they need early on to become the standout candidates top universities look for without gatekeeping or prohibitive costs.");
    join = CLOSED;
    expect(html()).toMatch(/<a [^>]*href="\/#waitlist"[^>]*>Join the waitlist<\/a>/);
    expect(html()).not.toContain("/register");
  });
});

/** The owner's approved wording (Dec 2026), pinned word for word. */
const APPROVED = {
  nameAndTitle: "Haider, Co-founder & CEO",
  profile:
    "Haider has spent 15 years in international student recruitment and admissions across Saudi Arabia, the UAE and Pakistan. He has guided 2,000+ students into universities in the UK, USA, Ireland, Europe, Australia and Malaysia, many of them with scholarships. He has worked directly with universities and language centres around the world, and co-founded The Admission Architect to give Pakistani students honest, independent advice.",
  highlights: ["15+ years in international admissions", "2,000+ students guided", "10+ countries", "Lahore-based, students worldwide"],
  heading: "A message from our co-founder",
  message: [
    "When I started in this field, I saw too many talented students make expensive decisions with poor advice: the wrong course, the wrong country, or a university chosen because someone earned a commission on it.",
    "After 15 years and more than 2,000 students guided from Saudi Arabia, the UAE and Pakistan into universities around the world, I came home to Lahore with one aim: to give Pakistani families the kind of honest guidance I would want for my own brother or sister.",
    "At The Admission Architect, we don't push you towards any university. We look at your grades, your budget and your goals, and we build a plan that fits you. Some of that plan you can start today with our free tools; the rest we work on together, one step at a time.",
    "No one can promise you an offer or a visa. What we can promise is clarity, honesty and someone in your corner from your first question to the day you fly.",
    "Building futures, together.",
    "Haider, Co-founder & CEO",
  ],
};

describe("A2 founder section", () => {
  it("uses the approved wording exactly", () => {
    expect(FOUNDER.nameAndTitle).toBe(APPROVED.nameAndTitle);
    expect(FOUNDER.profile).toBe(APPROVED.profile);
    expect(FOUNDER.highlights).toEqual(APPROVED.highlights);
    expect(FOUNDER.message.heading).toBe(APPROVED.heading);
    expect([...FOUNDER.message.paragraphs, FOUNDER.message.signOff, FOUNDER.message.signature]).toEqual(APPROVED.message);
  });

  it("shows the profile, the highlights strip and the whole message on /about, under #founder", () => {
    const page = visibleText(html());
    expect(html()).toContain('id="founder"');
    expect(html()).toMatch(/<h2[^>]*>Haider, Co-founder &amp; CEO<\/h2>/);
    expect(html()).toMatch(/<h3[^>]*>A message from our co-founder<\/h3>/);
    for (const line of [APPROVED.profile, ...APPROVED.highlights, ...APPROVED.message]) expect(page).toContain(line);
  });
});

describe("Data sources (HESA and CRICOS credits)", () => {
  it("credits HESA Discover Uni with the exact wording and links the licence", () => {
    expect(text().replace(/\s+/g, " ")).toContain("Course information contains data from HESA (Discover Uni), licensed under CC BY 4.0. We have selected, reformatted and added to this data.");
    expect(html()).toMatch(/<section id="data-sources"[^>]*>/);
    expect(html()).toContain('href="https://creativecommons.org/licenses/by/4.0/"');
  });

  it("credits CRICOS for Australian courses with the exact wording and links its licence", () => {
    expect(text().replace(/\s+/g, " ")).toContain(
      "Australian course information contains data from CRICOS (Australian Government Department of Education), licensed under CC BY 2.5 AU. We have selected, reformatted and added to this data. Read the CC BY 2.5 AU licence",
    );
    expect(html()).toContain('href="https://creativecommons.org/licenses/by/2.5/au/"');
  });
});
