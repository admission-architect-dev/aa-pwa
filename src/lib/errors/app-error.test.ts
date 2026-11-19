import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { decodeCursor, encodeCursor } from "@/lib/pagination/cursor";
import { emailSchema, safeKeySchema } from "@/lib/validation/common";

import { AppError, ERROR_CODES, toErrorBody } from "./app-error";

describe("standard error body (SRD 2.3, Appendix B)", () => {
  it("returns an AppError's code, message, details and the requestId", () => {
    const { status, body } = toErrorBody(
      new AppError("VALIDATION_FAILED", "Some fields are not valid.", [{ field: "email", code: "invalid", message: "Bad" }]),
      "req-1",
    );
    expect(status).toBe(400);
    expect(body).toEqual({
      error: { code: "VALIDATION_FAILED", message: "Some fields are not valid.", details: [{ field: "email", code: "invalid", message: "Bad" }], requestId: "req-1" },
    });
  });

  it("hides unexpected errors behind a generic 500, never leaking the message or stack", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { status, body } = toErrorBody(new Error("connection string mongodb://user:pass@host"), "req-2");
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toMatch(/mongodb|pass|stack|at /);
    expect(body.error).toMatchObject({ code: "INTERNAL_ERROR", requestId: "req-2" });
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("maps every Appendix B code to its HTTP status", () => {
    expect(ERROR_CODES).toMatchObject({ NOT_FOUND: 404, BOOKING_SLOT_TAKEN: 409, QUOTA_EXCEEDED: 413, RATE_LIMITED: 429, DEPENDENCY_UNAVAILABLE: 503 });
  });
});

describe("shared validation (SRD 2.4)", () => {
  it("rejects MongoDB operator and dotted keys", () => {
    for (const key of ["$ne", "$where", "a.b", "profile.role", ""]) expect(safeKeySchema.safeParse(key).success, key).toBe(false);
    expect(safeKeySchema.safeParse("accommodation").success).toBe(true);
    const record = z.record(safeKeySchema, z.string());
    expect(record.safeParse({ "$gt": "" }).success).toBe(false);
  });

  it("trims and lower-cases emails before validating", () => {
    expect(emailSchema.parse("  Ayesha@Example.COM ")).toBe("ayesha@example.com");
    expect(emailSchema.safeParse({ $ne: null }).success).toBe(false);
  });

  it("refuses a tampered pagination cursor", () => {
    const schema = z.object({ id: z.uuid() });
    expect(() => decodeCursor("not-base64-json", schema)).toThrow(AppError);
    expect(() => decodeCursor(encodeCursor({ id: "x" }), schema)).toThrow(/cursor/);
  });
});
