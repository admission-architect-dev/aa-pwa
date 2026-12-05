import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), notFound: vi.fn(), redirect: vi.fn() }));
vi.mock("../server/actions", () => ({}));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));

import { areaHomeTarget } from "@/features/auth/components/area-home";
import type { Role } from "@/lib/permissions/roles";

import { CheckInForm, EvaluationForm, IssueCertificateButton, RateInternForm, ReviewForm } from "./internship-forms";

const PRIMARY = /<button[^>]*class="[^"]*bg-brand[^"]*"[^>]*>/;

describe("partner review", () => {
  it("decision starts on 'Choose a decision' and keeps the same values", () => {
    const html = renderToStaticMarkup(<ReviewForm submissionId="s1" canRevise />);
    expect(html).toMatch(/<option value="" disabled="" selected="">Choose a decision<\/option>/);
    for (const value of ["accepted", "revision_requested", "rejected"]) expect(html).toContain(`value="${value}"`);
  });

  it("Save review, Save attendance, Save evaluation and Rate intern are primary buttons", () => {
    for (const [html, label] of [
      [renderToStaticMarkup(<ReviewForm submissionId="s1" canRevise />), "Save review"],
      [renderToStaticMarkup(<CheckInForm programmeId="p1" interns={[{ id: "i1", name: "Ali" }]} />), "Save attendance"],
      [renderToStaticMarkup(<EvaluationForm enrolmentId="e1" />), "Save evaluation"],
      [renderToStaticMarkup(<RateInternForm enrolmentId="e1" />), "Rate intern"],
    ] as const) {
      const button = new RegExp(`(<button[^>]*>)${label}</button>`).exec(html)?.[1] ?? "";
      expect(button, label).toMatch(PRIMARY);
    }
  });

  it("who attended: a 44 px row per intern, ticked by default, same field", () => {
    const html = renderToStaticMarkup(<CheckInForm programmeId="p1" interns={[{ id: "i1", name: "Ali" }, { id: "i2", name: "Sara" }]} />);
    expect(html.match(/<label class="flex min-h-11[^"]*has-checked:bg-brand-soft/g)).toHaveLength(2);
    expect(html).toMatch(/<input(?=[^>]*name="present")(?=[^>]*value="i1")(?=[^>]*checked="")[^>]*>/);
    expect(html).toMatch(/<input type="hidden" name="at" value=""\/>/);
  });

  it("Issue certificate is secondary and disabled with the reason until eligible", () => {
    const blocked = renderToStaticMarkup(<IssueCertificateButton enrolmentId="e1" canOverride={false} blockedReason="Available once the evaluation is saved." />);
    expect(blocked).toContain("Available once the evaluation is saved.");
    expect(blocked).toMatch(/<button[^>]*disabled=""[^>]*aria-describedby="certificate-reason-e1"[^>]*>Issue certificate/);
    expect(blocked).not.toMatch(PRIMARY);
    const ready = renderToStaticMarkup(<IssueCertificateButton enrolmentId="e1" canOverride={false} blockedReason={null} />);
    expect(ready).not.toMatch(/disabled=""[^>]*>Issue certificate/);
  });
});

describe("/partner, /mentor and /admin", () => {
  const partner = new Set<Role>(["partner"]);
  const admin = new Set<Role>(["admin", "super_admin"]);
  it("go to the dashboard only for that role", () => {
    expect(areaHomeTarget("partner", partner, "/partner/dashboard")).toEqual({ go: "/partner/dashboard" });
    expect(areaHomeTarget("super_admin", admin, "/admin/dashboard")).toEqual({ go: "/admin/dashboard" });
    expect(areaHomeTarget("student", partner, "/partner/dashboard")).toBe("not-found");
    expect(areaHomeTarget("mentor", admin, "/admin/dashboard")).toBe("not-found");
    expect(areaHomeTarget(null, partner, "/partner/dashboard")).toBe("login");
  });
});
