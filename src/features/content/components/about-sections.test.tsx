import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { JoinLink } from "@/features/auth/server/join-link";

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
    for (const value of ["Student first", "Honest by design", "Safe for everyone", "Access for all"]) expect(html()).toContain(value);
  });

  it("describes mentors by admissions experience, never as having studied abroad", () => {
    expect(text()).toContain("Our mentors have real experience of international admissions");
    expect(text()).not.toMatch(/studied abroad|done it before|been there/i);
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
