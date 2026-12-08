import { describe, expect, it } from "vitest";

import { notificationCopy } from "./notification-types";

describe("notification page copy", () => {
  it("talks to parents about their child", () => {
    expect(notificationCopy("parent")).toEqual({
      description: "Updates about your child's applications, sessions and payments.",
      empty: "Updates about your child's sessions, payments and applications will appear here.",
    });
  });

  it("keeps the student wording", () => {
    expect(notificationCopy("student")).toEqual({
      description: "Updates on your applications, bookings and requests.",
      empty: "Updates about your bookings, payments and applications will appear here.",
    });
  });
});
