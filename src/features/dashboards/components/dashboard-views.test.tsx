import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { CounsellorDashboard, StudentDashboard } from "../server/dashboards";

const fixtures = vi.hoisted(() => ({ student: null as unknown as StudentDashboard, counsellor: null as unknown as CounsellorDashboard, statuses: [] as string[] }));

vi.mock("../server/dashboards", () => ({
  studentDashboard: async () => fixtures.student,
  parentDashboard: async () => ({ children: [] }),
  counsellorDashboard: async () => fixtures.counsellor,
  adminDashboard: vi.fn(),
}));
vi.mock("@/features/applications/server/applications", () => ({
  listApplications: async () => fixtures.statuses.map((status, index) => ({ id: `a${index}`, status })),
}));
vi.mock("@/features/help/components/help-views", () => ({ FirstVisitTour: () => null }));
vi.mock("@/features/admin/server/reports", () => ({ listAudit: vi.fn() }));
vi.mock("@/lib/server-deps", () => ({ getServerDeps: () => ({ clock: { now: () => new Date("2026-12-02T04:00:00Z") } }) }));
vi.mock("@/features/profiles/server/profile", () => ({ getOwnProfile: async () => ({ name: "Ayesha Khan" }) }));

import { AdminHomeView, AdminUserSearch, CounsellorHome, daysLeftLabel, daysUntil, DashboardGreeting, documentTitle, greetingFor, needsAttention, replyLabel, StudentHome } from "./dashboard-views";

const user = { id: "u1", role: "student", status: "active", permissions: new Set(), sessionId: "s1" } as never;
const EMPTY: StudentDashboard = { nextSteps: [], deadlines: [], documents: { approved: 0, required: 0 }, applications: { total: 0, submitted: 0, offers: 0 }, sessions: [], scores: [], internships: [] };
const render = async (data: StudentDashboard, statuses: string[] = []) => {
  fixtures.student = data;
  fixtures.statuses = statuses;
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
    expect(html).toContain("3 days left");
  });

  it("never shows mockup sample values", async () => {
    const html = await render(EMPTY);
    for (const sample of ["[University", "[Mentor name]", "2 of 5 steps", "Statement review", "7.0"]) expect(html).not.toContain(sample);
  });

  it("asks the assistant with a real box that opens /ai-assistant?q=", async () => {
    const html = await render(EMPTY);
    expect(html).toMatch(/<form [^>]*action="\/ai-assistant"/);
    expect(html).toMatch(/<input [^>]*aria-labelledby="assistant"[^>]*name="q"/);
    expect(html).toMatch(/<button type="submit"[^>]*>Ask<\/button>/);
  });

  it("counts applications the same way as the Applications page (offers aren't counted as submitted)", async () => {
    const html = await render(EMPTY, ["planning", "submitted", "interview", "offer_conditional", "enrolled", "rejected"]);
    const tile = (label: string) => new RegExp(`<dt[^>]*>${label}</dt><dd[^>]*>([0-9]+)</dd>`).exec(html)?.[1];
    expect(tile("Tracked")).toBe("6");
    expect(tile("Submitted")).toBe("2");
    expect(tile("Offers")).toBe("2");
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
    expect([daysLeftLabel(0), daysLeftLabel(1), daysLeftLabel(5)]).toEqual(["Today", "1 day left", "5 days left"]);
  });
});

describe("mentor dashboard (Mentor-Dashboard)", () => {
  const NONE: CounsellorDashboard = { students: [], leads: [], today: [], documentsToReview: [], deadlines: [] };
  const renderMentor = async (data: CounsellorDashboard) => {
    fixtures.counsellor = data;
    return renderToStaticMarkup(await CounsellorHome({ user: { ...(user as object), role: "mentor" } as never }));
  };

  it("shows an empty state in every card for a mentor with nothing yet", async () => {
    const html = await renderMentor(NONE);
    for (const text of ["No sessions today.", "No new enquiries assigned to you.", "Nothing waiting for you.", "No deadlines in the next 14 days.", "Students appear here after their first session with you."]) {
      expect(html).toContain(text);
    }
    for (const label of ["Sessions today", "Enquiries to answer", "Documents to approve", "Your students"]) expect(html).toContain(label);
  });

  it("counts the tiles from the lists, and caps at 20+ where the list is capped", async () => {
    const leads = Array.from({ length: 20 }, (_, index) => ({ id: `l${index}`, name: `Lead ${index}`, hoursLeft: 10 + index }));
    const html = await renderMentor({ ...NONE, leads, students: [{ id: "s1", name: "Bilal", inactive: true }] });
    expect(html).toContain(">20+</p>");
    expect(html).toContain("1 inactive for 30+ days");
    expect(html).toContain("Inactive 30+ days");
  });

  it("writes reply times and deadlines in words", async () => {
    const html = await renderMentor({
      ...NONE,
      leads: [{ id: "l1", name: "Hina", hoursLeft: 6 }],
      deadlines: [{ applicationId: "a1", studentName: "Bilal", universityName: "Northgate", deadline: "2026-12-11" }],
    });
    expect(html).toContain("Reply within 6 h");
    expect(html).toContain("10 days left"); // to 23:59 PKT on 11 Dec, like the applications page
    expect(html).toContain('href="/mentor/leads/l1"');
    expect(html).toContain('href="/mentor/applications/a1"');
    expect(replyLabel(0)).toEqual({ text: "Reply overdue", tone: "danger" });
    expect(replyLabel(3).tone).toBe("danger");
  });

  it("links sessions to their booking and documents to the student, with catalogue titles", async () => {
    const html = await renderMentor({
      ...NONE,
      today: [{ id: "b1", name: "Personal statement review", startAt: "2026-12-02T06:00:00.000Z", withName: "Bilal" }],
      documentsToReview: [{ documentId: "d1", studentId: "s1", studentName: "Bilal", typeKey: "proof-of-address" }],
    });
    expect(html).toContain('href="/mentor/bookings/b1"');
    expect(html).toContain(">11:00</span>");
    expect(html).toContain("Proof of Address");
    expect(html).toContain('href="/mentor/students/s1"');
    expect(documentTitle("custom-thing")).toBe("Custom thing");
  });

  it("counts days left like the applications page: up to 23:59 Pakistan time on the deadline day", () => {
    expect(daysUntil("2026-12-02", new Date("2026-12-02T04:00:00Z"))).toBe(1);
    expect(daysUntil("2026-12-12", new Date("2026-12-03T22:00:00Z"))).toBe(9); // 03:00 on 4 Dec in Karachi
    expect(daysLeftLabel(daysUntil("2026-12-02", new Date("2026-12-02T04:00:00Z")))).toBe("1 day left");
  });

  it("never shows mockup sample values", async () => {
    const html = await renderMentor(NONE);
    for (const sample of ["[Student", "[Lead name]", "45 min", "Join", "Mark contacted", "Approve<", "shared today"]) expect(html).not.toContain(sample);
  });
});

describe("admin dashboard (Admin-Dashboard)", () => {
  const tiles = [
    { label: "New enquiries", value: 3, href: "/admin/leads", warn: false },
    { label: "Support questions open", value: 2, href: "/admin/support", warn: true },
    { label: "Partners to verify", value: 0, href: "/admin/internships", warn: false },
  ];
  const activity = [
    { id: "a1", at: "2026-12-04T12:20:00Z", actor: "admin 2f1c0b8e-1111", action: "payment.paid" },
    { id: "a2", at: "2026-12-04T11:05:00Z", actor: "job auth.session-guard", action: "lab.something_new" },
  ];

  it("shows every tile with its number and link, and says Needs action in words", () => {
    const html = renderToStaticMarkup(<AdminHomeView tiles={tiles} superAdmin={null} activity={[]} />);
    for (const tile of tiles) expect(html).toContain(`href="${tile.href}"`);
    expect(html).toContain(">New enquiries<");
    expect(html.match(/Needs action/g)).toHaveLength(1);
  });

  it("lists every tile with work waiting under Needs attention, overdue first, not empty ones", () => {
    const html = renderToStaticMarkup(<AdminHomeView tiles={tiles} superAdmin={null} activity={[]} />);
    const attention = html.slice(html.indexOf("Needs attention"));
    expect(attention).toContain("2 waiting");
    expect(attention).toContain("3 waiting");
    expect(attention.indexOf("2 waiting")).toBeLessThan(attention.indexOf("3 waiting"));
    expect(attention).not.toContain("0 waiting");
  });

  it("needsAttention: documents, support, partners, programmes and questions with work waiting", () => {
    const all = ["Documents to review", "Support questions open", "Partners to verify", "Programmes to review", "Questions to review", "New enquiries"].map((label) => ({ label, value: 1, href: "/admin", warn: false }));
    expect(needsAttention(all).map((tile) => tile.label)).toEqual(all.map((tile) => tile.label));
    expect(needsAttention(all.map((tile) => ({ ...tile, value: 0 })))).toEqual([]);
    // A count that isn't work (e.g. users) never appears unless it's flagged.
    expect(needsAttention([{ label: "Users", value: 40, href: "/admin/users", warn: false }])).toEqual([]);
  });

  it("says when nothing needs attention", () => {
    const html = renderToStaticMarkup(<AdminHomeView tiles={tiles.map((tile) => ({ ...tile, value: 0, warn: false }))} superAdmin={null} activity={[]} />);
    expect(html).toContain("Nothing needs attention right now.");
  });

  it("shows recent activity in plain words, PKT times, no ids, raw code when unknown", () => {
    const html = renderToStaticMarkup(<AdminHomeView tiles={tiles} superAdmin={null} activity={activity} />);
    expect(html).toContain("An admin");
    expect(html).toContain("Payment received");
    expect(html).toContain("lab.something_new");
    expect(html).toContain("17:20");
    expect(html).not.toContain("2f1c0b8e");
    expect(html).toContain('href="/admin/audit"');
  });

  it("B17: recent activity names the person when the name is known", () => {
    const named = [{ ...activity[0]!, actorName: "Sara Admin" }, activity[1]!];
    const html = renderToStaticMarkup(<AdminHomeView tiles={tiles} superAdmin={null} activity={named} />);
    expect(html).toContain(">Sara Admin<");
    expect(html).not.toContain("An admin");
    expect(html).toContain("The system");
  });

  it("hides recent activity for accounts without audit access", () => {
    const html = renderToStaticMarkup(<AdminHomeView tiles={tiles} superAdmin={null} activity={null} />);
    expect(html).not.toContain("Recent activity");
  });

  it("marks super admin spending at 80% or more in words", () => {
    const html = renderToStaticMarkup(<AdminHomeView tiles={tiles} superAdmin={{ spend: [{ label: "Groq", percent: 85 }, { label: "Email", percent: 10 }] }} activity={null} />);
    expect(html).toContain("Groq 85% (80% or more)");
    expect(html).toContain("Email 10%<");
  });

  it("searches users from the dashboard", () => {
    const html = renderToStaticMarkup(<AdminUserSearch />);
    expect(html).toContain('action="/admin/users"');
    expect(html).toContain('name="q"');
    expect(html).toContain("Search users");
  });
});
