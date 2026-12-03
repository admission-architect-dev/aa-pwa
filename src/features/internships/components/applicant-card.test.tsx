import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/notifications/server/notification-center", () => ({ countUnread: vi.fn() }));
vi.mock("@/features/profiles/server/profile", () => ({ getOwnProfile: vi.fn() }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));
vi.mock("./internship-forms", () => ({
  ApplicantActions: ({ status }: { status: string }) => <div data-actions={status} />,
}));

import type { ApplicantView } from "../server/intern-applications";
import { ApplicantCard, statusWord } from "./applicant-card";

const base: ApplicantView = {
  id: "app-1",
  studentName: "Test Applicant",
  email: "student@example.com",
  phone: "+447700900123",
  under18: false,
  statement: "I like marketing.",
  answers: ["To learn."],
  cvDocumentId: null,
  status: "offered",
  createdAt: "2026-12-01T09:00:00.000Z",
};

const render = (applicant: ApplicantView) => renderToStaticMarkup(<ApplicantCard applicant={applicant} questions={["Why do you want to join?"]} />);

describe("ApplicantCard", () => {
  it("under 18: shows the Under 18 label and the safeguarding note, never the email or phone", () => {
    const html = render({ ...base, under18: true });
    expect(html).toContain("Under 18");
    expect(html).toContain("Their personal email and phone stay private.");
    expect(html).not.toContain("student@example.com");
    expect(html).not.toContain("+447700900123");
    expect(html).not.toContain("@example.com");
  });

  it("adult after an offer: shows the contact details and no Under 18 label", () => {
    const html = render(base);
    expect(html).toContain("student@example.com · +447700900123");
    expect(html).not.toContain("Under 18");
  });

  it("adult before an offer: says contact details come with the offer", () => {
    const html = render({ ...base, email: null, phone: null, status: "submitted" });
    expect(html).toContain("Contact details appear once you make an offer.");
    expect(html).toContain("Submitted");
  });

  it("shows initials, the applied date, the answer under its question and the actions", () => {
    const html = render(base);
    expect(html).toContain("TA");
    expect(html).toContain("Applied 1 Dec 2026");
    expect(html).toContain("Why do you want to join?</dt><dd");
    expect(html).toContain('data-actions="offered"');
  });

  it("writes statuses as words", () => {
    expect(statusWord("in_review")).toBe("In review");
    expect(statusWord("waitlisted")).toBe("Waitlisted");
  });
});
