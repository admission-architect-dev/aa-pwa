import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { BookingView } from "../server/booking-queries";
import { BookingList } from "./booking-list";
import { studentTabs } from "./mentor-student-nav";

describe("mentor student tabs", () => {
  const id = "3f1c2b9e-1111-4222-8333-444455556666";

  it("lists Documents first and marks it current on the student page", () => {
    const tabs = studentTabs(id, `/mentor/students/${id}`);
    expect(tabs.map((tab) => tab.label)).toEqual(["Documents", "University shortlist", "Applications", "Career test", "Shared chats"]);
    expect(tabs[0]).toEqual({ href: `/mentor/students/${id}`, label: "Documents", current: true });
    expect(tabs.filter((tab) => tab.current)).toHaveLength(1);
  });

  it("marks the sub-page you're on", () => {
    for (const [path, label] of [
      ["shortlist", "University shortlist"],
      ["applications", "Applications"],
      ["career-test", "Career test"],
      ["chats", "Shared chats"],
    ] as const) {
      const current = studentTabs(id, `/mentor/students/${id}/${path}`).filter((tab) => tab.current);
      expect(current.map((tab) => tab.label)).toEqual([label]);
    }
  });
});

describe("mentor bookings list", () => {
  const booking = {
    id: "b1",
    sessionName: "Consultation",
    mentorId: "mentor-1",
    mentorName: "Sara Khan",
    studentId: "student-1",
    studentName: "Ali Raza",
    startAt: "2026-12-10T10:00:00.000Z",
    endAt: "2026-12-10T10:30:00.000Z",
    status: "confirmed",
  } as BookingView;

  it("leaves out 'with <name>' when the mentor is the viewer", () => {
    const html = renderToStaticMarkup(<BookingList bookings={[booking]} basePath="/mentor/bookings" timeZone="Asia/Karachi" empty="None" viewerId="mentor-1" />);
    expect(html).toContain("Ali Raza");
    expect(html).not.toContain("with Sara Khan");
  });

  it("still names the mentor for staff", () => {
    const html = renderToStaticMarkup(<BookingList bookings={[booking]} basePath="/admin/bookings" timeZone="Asia/Karachi" empty="None" />);
    expect(html).toContain("with Sara Khan");
  });
});
