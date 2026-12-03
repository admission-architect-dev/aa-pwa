import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("../server/actions", () => ({ completeWalkthrough: vi.fn(), saveTip: vi.fn() }));

import { Walkthrough } from "./help-client";

describe("quick tour", () => {
  it("makes the Go there link a 44 px touch target (review 2026-12-04)", () => {
    const html = renderToStaticMarkup(<Walkthrough steps={[{ title: "Your child's progress", text: "See sessions and payments.", href: "/dashboard" }]} startOpen />);
    const link = html.match(/<a [^>]*>\s*Go there\s*<\/a>/)?.[0] ?? "";
    expect(link).toContain('href="/dashboard"');
    expect(link).toContain("min-h-11");
  });
});
