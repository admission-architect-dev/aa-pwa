import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as null | { role: string } }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: async () => session.user }));
const join = vi.hoisted(() => ({ href: "/register", label: "Get started", signUpOpen: true }));
vi.mock("@/features/auth/server/join-link", () => ({ getJoinLink: () => join }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", unstable_rethrow: () => undefined }));

import { PublicHeader, PublicHeaderActions } from "./public-header";

beforeEach(() => {
  session.user = null;
  Object.assign(join, { href: "/register", label: "Get started", signUpOpen: true });
});

/** The class list of every link or placeholder with this text. */
const classesOf = (html: string, label: string) => [...html.matchAll(new RegExp(`<(?:a|span) [^>]*class="([^"]*)"[^>]*>${label}</`, "g"))].map((match) => match[1]);

describe("public header account buttons", () => {
  it("signed out: Log in and Get started", async () => {
    const html = renderToStaticMarkup(await PublicHeaderActions({ place: "bar" }));
    expect(html).toMatch(/<a [^>]*href="\/login"[^>]*>Log in<\/a>/);
    expect(html).toMatch(/<a [^>]*href="\/register"[^>]*>Get started<\/a>/);
    expect(html).not.toContain("Go to dashboard");
  });

  it("signed in: only 'Go to dashboard', to the role's own home", async () => {
    session.user = { role: "student" };
    let html = renderToStaticMarkup(await PublicHeaderActions({ place: "bar" }));
    expect(html).toMatch(/<a [^>]*href="\/dashboard"[^>]*>Go to dashboard<\/a>/);
    expect(html).not.toContain("Log in");
    session.user = { role: "mentor" };
    html = renderToStaticMarkup(await PublicHeaderActions({ place: "menu" }));
    expect(html).toMatch(/<a [^>]*href="\/mentor\/dashboard"[^>]*>Go to dashboard<\/a>/);
  });

  it.each(["bar", "menu"] as const)("keeps every account button on one line (%s)", async (place) => {
    const labels = async () => renderToStaticMarkup(await PublicHeaderActions({ place }));
    const signedOut = await labels();
    Object.assign(join, { href: "/#waitlist", label: "Join the waitlist", signUpOpen: false });
    const waitlist = await labels();
    session.user = { role: "student" };
    const signedIn = await labels();
    for (const [html, label] of [[signedOut, "Log in"], [signedOut, "Get started"], [waitlist, "Join the waitlist"], [signedIn, "Go to dashboard"]] as const) {
      expect(classesOf(html, label), label).toEqual([expect.stringContaining("whitespace-nowrap")]);
    }
  });

  it("the placeholder doesn't wrap either, so nothing jumps", () => {
    const html = renderToStaticMarkup(<PublicHeader />);
    for (const label of ["Log in", "Get started"]) {
      const found = classesOf(html, label);
      expect(found.length).toBeGreaterThan(0);
      for (const classes of found) expect(classes).toContain("whitespace-nowrap");
    }
  });

  it("while the session check runs, holds the space with an invisible placeholder and no links", () => {
    // Static render shows the Suspense fallbacks.
    const html = renderToStaticMarkup(<PublicHeader />);
    expect(html).toMatch(/<span aria-hidden="true" class="invisible contents">/);
    expect(html).not.toContain('href="/login"');
    expect(html).not.toContain("Go to dashboard");
  });
});
