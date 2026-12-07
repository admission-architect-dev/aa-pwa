import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { PARENT_PAGES, parentMayOpen } from "./navigation";

const PORTAL = "src/app/(portal)";

describe("QA #38: parents open only the pages in their menu", () => {
  it("allows the parent menu and the pages under it, nothing else", () => {
    expect([...PARENT_PAGES].sort()).toEqual(["/dashboard", "/documents/forms", "/help", "/notifications", "/payments", "/profile", "/settings"]);
    for (const path of ["/dashboard", "/documents/forms", "/documents/forms/signed/abc", "/payments/123", "/settings"]) expect(parentMayOpen(path), path).toBe(true);
    for (const path of ["/documents", "/mock-tests", "/university-finder/saved", "/guardian", "/paymentsx", "/command-center/1"]) expect(parentMayOpen(path), path).toBe(false);
  });

  it("every parent page exists, and every other portal section is wrapped in StudentOnly", () => {
    for (const page of PARENT_PAGES) expect(existsSync(join(PORTAL, page, "page.tsx")), page).toBe(true);
    const sections = readdirSync(PORTAL).filter((name) => statSync(join(PORTAL, name)).isDirectory());
    const open: string[] = [];
    for (const section of sections) {
      if (PARENT_PAGES.some((page) => page === `/${section}`)) continue;
      // /documents: the vault page itself is gated; /documents/forms stays open for parents.
      const gate = section === "documents" ? join(PORTAL, section, "page.tsx") : join(PORTAL, section, "layout.tsx");
      if (!existsSync(gate) || !readFileSync(gate, "utf8").includes("<StudentOnly>")) open.push(`/${section}`);
    }
    expect(open).toEqual([]);
  });
});
