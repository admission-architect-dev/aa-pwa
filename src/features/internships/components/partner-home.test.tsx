import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { OrgSupervisor } from "../server/programmes";

const fixtures = vi.hoisted(() => ({ supervisors: [] as OrgSupervisor[] }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), notFound: vi.fn() }));
vi.mock("../server/actions", () => ({}));
vi.mock("../server/access", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/access")>()),
  orgOf: async () => ({ _id: "org-1", legalName: "Acme Ltd", website: "https://acme.com", memberIds: ["p1", "p2"], status: "approved", agreement: null, safeguarding: [] }),
}));
vi.mock("../server/programmes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/programmes")>()),
  listOrgSupervisors: async () => fixtures.supervisors,
}));

import { PartnerHome } from "./internship-views";

const user = { id: "p1", role: "partner" } as never;

describe("partner dashboard supervisors (QA #40)", () => {
  it("lists each current supervisor with their role, safeguarding status and who 'you' are", async () => {
    fixtures.supervisors = [
      { id: "p1", name: "Hira Khan", role: "lead", safeguarded: false },
      { id: "p2", name: "Omar Ali", role: "supervisor", safeguarded: true },
    ];
    const html = renderToStaticMarkup(await PartnerHome({ user }));
    const box = html.slice(html.indexOf('id="members"'));
    expect(box).toContain("Hira Khan (you)");
    expect(box).toContain("Organisation lead");
    expect(box).toContain("Omar Ali");
    expect(box).not.toContain("Omar Ali (you)");
    expect(box).toContain(">Supervisor<");
    expect(box).toContain("Safeguarding accepted");
    expect(box).toContain("Safeguarding not accepted yet");
    expect(box.indexOf("Omar Ali")).toBeLessThan(box.indexOf("<form"));
  });

  it("shows no list when there's nobody to show", async () => {
    fixtures.supervisors = [];
    const html = renderToStaticMarkup(await PartnerHome({ user }));
    expect(html.slice(html.indexOf('id="members"'))).not.toContain("<ul");
  });
});
