import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { StudentDashboard } from "../server/dashboards";

const fixtures = vi.hoisted(() => ({ student: null as unknown as StudentDashboard }));

vi.mock("../server/dashboards", () => ({
  studentDashboard: async () => fixtures.student,
  parentDashboard: async () => ({ children: [] }),
  counsellorDashboard: vi.fn(),
  adminDashboard: vi.fn(),
}));
vi.mock("@/features/help/components/help-views", () => ({ FirstVisitTour: () => null }));
vi.mock("@/lib/server-deps", () => ({ getServerDeps: () => ({ clock: { now: () => new Date("2026-12-02T04:00:00Z") } }) }));
vi.mock("@/features/profiles/server/profile", () => ({ getOwnProfile: async () => ({ name: "Ayesha Khan" }) }));

import { daysLeftLabel, DashboardGreeting, greetingFor, StudentHome } from "./dashboard-views";

const user = { id: "u1", role: "student", status: "active", permissions: new Set(), sessionId: "s1" } as never;
const EMPTY: StudentDashboard = { nextSteps: [], deadlines: [], documents: { approved: 0, required: 0 }, applications: { total: 0, submitted: 0, offers: 0 }, sessions: [], scores: [], internships: [] };
const render = async (data: StudentDashboard) => {
  fixtures.student = data;
  return renderToStaticMarkup(await StudentHome({ user }));
};

describe("student dashboard", () => {
  it("shows an empty state in every card for a new student", async () => {
    const html = await render(EMPTY);
    for (const text of ["You&#x27;re on track", "No applications yet", "No sessions booked", "No deadlines in the next 60 days", "No scores yet"]) expect(html).toContain(text);
  });

  it("labels mock scores as estimates and shows each score's source", async () => {
    const html = await render({ ...EMPTY, scores: [{ exam: "IELTS", score: 6.5, source: "mock" }, { exam: "SAT", score: 1400, source: "verified" }] });
    expect(html).toContain("Mock test estimate");
    expect(html).toContain("Verified by our team");
    expect(html).toContain("Mock scores are estimates, not official results.");
  });

  it("writes the documents count in words beside the ring", async () => {
    const html = await render({ ...EMPTY, documents: { approved: 6, required: 10 } });
    expect(html).toContain('aria-label="6 of 10 required documents approved"');
    expect(html).toMatch(/6 of 10<\/span> required documents approved/);
  });

  it("shows deadlines as words, never colour alone", async () => {
    const html = await render({ ...EMPTY, deadlines: [{ label: "Uni deadline", date: "2026-12-05", href: "/command-center/x", daysLeft: 3 }] });
    expect(html).toContain("In 3 days");
  });

  it("never shows mockup sample values", async () => {
    const html = await render(EMPTY);
    for (const sample of ["[University", "[Mentor name]", "2 of 5 steps", "Statement review", "7.0"]) expect(html).not.toContain(sample);
  });

  it("links the assistant box to the assistant page", async () => {
    expect(await render(EMPTY)).toMatch(/<a [^>]*href="\/ai-assistant"/);
  });
});

describe("greeting", () => {
  it("greets by first name with the date in Pakistan time", async () => {
    const html = renderToStaticMarkup(await DashboardGreeting({ user }));
    expect(html).toContain("Good morning, Ayesha");
    expect(html).toContain("Wednesday 2 December");
  });

  it("picks the greeting by hour and days-left words", () => {
    expect([greetingFor(9), greetingFor(13), greetingFor(20)]).toEqual(["Good morning", "Good afternoon", "Good evening"]);
    expect([daysLeftLabel(0), daysLeftLabel(1), daysLeftLabel(5)]).toEqual(["Today", "Tomorrow", "In 5 days"]);
  });
});
