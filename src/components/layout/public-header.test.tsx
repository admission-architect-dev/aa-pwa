import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as null | { role: string } }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: async () => session.user }));
vi.mock("@/features/auth/server/join-link", () => ({ getJoinLink: () => ({ href: "/register", label: "Get started", signUpOpen: true }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", unstable_rethrow: () => undefined }));

import { PublicHeader, PublicHeaderActions } from "./public-header";

beforeEach(() => {
  session.user = null;
});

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

  it("while the session check runs, holds the space with an invisible placeholder and no links", () => {
    // Static render shows the Suspense fallbacks.
    const html = renderToStaticMarkup(<PublicHeader />);
    expect(html).toMatch(/<span aria-hidden="true" class="invisible contents">/);
    expect(html).not.toContain('href="/login"');
    expect(html).not.toContain("Go to dashboard");
  });
});
