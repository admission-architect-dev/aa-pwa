import { describe, expect, it } from "vitest";

import { HOUR_MS, MINUTE_MS } from "@/lib/time/clock";

import { homePathFor, sessionEndReason, shouldTouchLastSeen } from "./session-policy";

const signedInAt = new Date("2026-11-20T08:00:00Z");
const at = (ms: number) => new Date(signedInAt.getTime() + ms);
const base = { signedInAt, lastSeenAt: signedInAt, sessionCountry: "PK", requestCountry: "PK" } as const;

describe("session rules (SRD 4.1, ADM-01, AUTH-05)", () => {
  it("students and parents aren't limited to 8 hours (30 days sliding is Better Auth's)", () => {
    expect(sessionEndReason({ ...base, role: "student", lastSeenAt: null, now: at(10 * 24 * HOUR_MS) })).toBeNull();
    expect(sessionEndReason({ ...base, role: "parent", now: at(9 * HOUR_MS) })).toBeNull();
  });

  it("ends staff sessions 8 hours after sign-in, however active they were", () => {
    expect(sessionEndReason({ ...base, role: "mentor", now: at(8 * HOUR_MS) })).toBeNull();
    expect(sessionEndReason({ ...base, role: "mentor", lastSeenAt: at(8 * HOUR_MS), now: at(8 * HOUR_MS + 1) })).toBe("staff_limit");
    expect(sessionEndReason({ ...base, role: "content_editor", signedInAt: null, now: at(0) })).toBe("staff_limit");
  });

  it("ends Admin and Super Admin sessions after 30 minutes idle (idle 31 minutes → re-login)", () => {
    expect(sessionEndReason({ ...base, role: "admin", lastSeenAt: at(0), now: at(30 * MINUTE_MS) })).toBeNull();
    expect(sessionEndReason({ ...base, role: "admin", lastSeenAt: at(0), now: at(31 * MINUTE_MS) })).toBe("idle");
    expect(sessionEndReason({ ...base, role: "super_admin", lastSeenAt: at(2 * HOUR_MS), now: at(2 * HOUR_MS + 29 * MINUTE_MS) })).toBeNull();
    expect(sessionEndReason({ ...base, role: "mentor", lastSeenAt: at(0), now: at(3 * HOUR_MS) })).toBeNull();
  });

  it("doesn't sign Content Editors out while they write a long article, but still needs their two-step code", () => {
    expect(sessionEndReason({ ...base, role: "content_editor", mfaVerifiedAt: signedInAt, lastSeenAt: at(0), now: at(31 * MINUTE_MS) })).toBeNull();
    expect(sessionEndReason({ ...base, role: "content_editor", mfaVerifiedAt: null, now: at(11 * MINUTE_MS) })).toBe("mfa_timeout");
  });

  it("ends a session used from a different known country, and ignores unknown countries", () => {
    expect(sessionEndReason({ ...base, role: "student", requestCountry: "GB", now: at(1) })).toBe("country_change");
    expect(sessionEndReason({ ...base, role: "student", requestCountry: null, now: at(1) })).toBeNull();
    expect(sessionEndReason({ ...base, role: "student", sessionCountry: null, requestCountry: "GB", now: at(1) })).toBeNull();
  });

  it("sends each role to its own area after sign-in", () => {
    expect(homePathFor("student")).toBe("/dashboard");
    expect(homePathFor("mentor")).toBe("/mentor/dashboard");
    expect(homePathFor("partner")).toBe("/partner/dashboard");
    expect(homePathFor("super_admin")).toBe("/admin/dashboard");
    expect(homePathFor("content_editor")).toBe("/studio");
  });

  it("writes last-active at most once a minute", () => {
    expect(shouldTouchLastSeen(null, at(0))).toBe(true);
    expect(shouldTouchLastSeen(at(0), at(59_000))).toBe(false);
    expect(shouldTouchLastSeen(at(0), at(60_000))).toBe(true);
  });
});
