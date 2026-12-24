import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const pathname = vi.hoisted(() => ({ value: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), unstable_rethrow: vi.fn() }));
vi.mock("../server/actions", () => ({ askAssistant: vi.fn() }));
vi.mock("@/features/settings/server/settings", () => ({ getSetting: vi.fn() }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));

import { ArchieMark } from "@/components/brand/archie-mark";
import { FOOTER_NAV, PORTAL_PRIMARY_NAV, PUBLIC_NAV, portalNavFor } from "@/constants/navigation";

import { ARCHIE_POSITION, ArchieButton, archieButtonShownOn } from "./archie-button";
import { archieChatFor } from "./archie-launcher";

describe("Archie's mark", () => {
  it("is decorative and uses the right colours for each tone", () => {
    const navy = renderToStaticMarkup(<ArchieMark tone="navy" />);
    expect(navy).toContain('aria-hidden="true"');
    expect(navy).toContain('fill="#0F3152"');
    expect(navy).toContain('fill="#CFA96E"');
    expect(renderToStaticMarkup(<ArchieMark tone="light" />)).toMatch(/fill="#FFFFFF".*fill="#CFA96E"/);
    expect(renderToStaticMarkup(<ArchieMark tone="onGold" />)).toMatch(/fill="#0F3152".*fill="#FFFFFF"/);
    expect(renderToStaticMarkup(<ArchieMark size={60} />)).toContain('width="60"');
  });
});

describe("Ask Archie button", () => {
  it("is hidden on the assistant pages and shown elsewhere", () => {
    for (const path of ["/assistant", "/ai-assistant", "/ai-assistant/history", "/ai-assistant/tickets/new", "/mock-tests/attempts/1"]) expect(archieButtonShownOn(path), path).toBe(false);
    for (const path of ["/", "/guides", "/dashboard", "/documents", "/mock-tests", "/assistants-guide"]) expect(archieButtonShownOn(path), path).toBe(true);
  });

  it("is named 'Ask Archie', gold, 60 px, with a focus ring, and the panel starts closed", () => {
    pathname.value = "/dashboard";
    const html = renderToStaticMarkup(<ArchieButton placement="portal" signedIn saveHistory retentionMonths={12} />);
    expect(html).toMatch(/<button[^>]*aria-label="Ask Archie"/);
    expect(html).toContain("bg-accent");
    expect(html).toContain("size-15");
    expect(html).toContain("focus-visible:outline-3");
    expect(html).toContain('aria-expanded="false"');
    // A closed native <dialog>: Escape and focus containment come with showModal().
    expect(html).toMatch(/<dialog[^>]*aria-labelledby="archie-title"/);
    expect(html).not.toMatch(/<dialog[^>]*\sopen/);
    expect(html).toContain("Archie, your AI guide");
    expect(html).toContain("An AI assistant, not a person.");
    expect(html).toContain('aria-label="Close Archie"');
    // The chat only loads when someone opens the panel.
    expect(html).not.toContain("<textarea");
  });

  it("renders nothing on the assistant pages", () => {
    pathname.value = "/ai-assistant";
    expect(renderToStaticMarkup(<ArchieButton placement="portal" signedIn saveHistory retentionMonths={12} />)).toBe("");
    pathname.value = "/assistant";
    expect(renderToStaticMarkup(<ArchieButton placement="public" signedIn={false} saveHistory={false} retentionMonths={12} />)).toBe("");
  });

  it("sits above the phone tab bar in the portal, with a gap", () => {
    expect(ARCHIE_POSITION.portal).toContain("bottom-[calc(4.25rem+1rem+env(safe-area-inset-bottom))]");
    expect(ARCHIE_POSITION.portal).toContain("lg:bottom-6");
  });
});

describe("which chat Archie opens", () => {
  it("public when signed out; the saved chat for students and parents", () => {
    expect(archieChatFor(null)).toEqual({ signedIn: false, saveHistory: false });
    expect(archieChatFor("student")).toEqual({ signedIn: true, saveHistory: true });
    expect(archieChatFor("parent")).toEqual({ signedIn: true, saveHistory: true });
    // Staff on a public page get what /assistant gives them: signed in, nothing saved.
    expect(archieChatFor("mentor")).toEqual({ signedIn: true, saveHistory: false });
  });
});

describe("navigation", () => {
  it("says 'Ask Archie' in the footer and the student menu, and isn't in the top menu (owner, 24 Dec 2026)", () => {
    expect(PUBLIC_NAV.map((item) => item.href)).not.toContain("/assistant");
    expect(FOOTER_NAV.flatMap((group) => group.items).find((item) => item.href === "/assistant")?.label).toBe("Ask Archie");
    expect(PORTAL_PRIMARY_NAV.find((item) => item.href === "/ai-assistant")?.label).toBe("Ask Archie");
    expect(portalNavFor("student").phoneMore.find((item) => item.href === "/ai-assistant")?.label).toBe("Ask Archie");
  });

  it("parent, mentor, partner and admin menus have no Archie link", () => {
    for (const role of ["parent", "mentor", "partner", "admin"]) {
      const nav = portalNavFor(role);
      const all = [...nav.primary, ...nav.more, ...nav.tabs, ...nav.phoneMore, ...(nav.groups?.flatMap((group) => group.items) ?? [])];
      expect(all.some((item) => item.href.includes("assistant") || item.label.includes("Archie")), role).toBe(false);
    }
  });

  it("the student phone tab bar is unchanged", () => {
    expect(portalNavFor("student").tabs.map((tab) => tab.label)).toEqual(["Home", "Apply", "Docs", "Prep"]);
  });
});
