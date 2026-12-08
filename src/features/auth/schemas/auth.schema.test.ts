import { describe, expect, it } from "vitest";

import { ageOn, signInSchema, signUpSchema } from "./auth.schema";

const valid = {
  name: "  Ayesha Khan ",
  email: "  Ayesha@Example.COM ",
  password: "a long enough passphrase",
  dateOfBirth: "2005-03-14",
  countryCode: "pk",
  acceptTerms: true,
};

describe("AUTH-01 sign-up rules", () => {
  it("trims and normalises before validating", () => {
    expect(signUpSchema.parse(valid)).toEqual({
      ...valid,
      name: "Ayesha Khan",
      email: "ayesha@example.com",
      countryCode: "PK",
    });
  });

  it.each([
    ["name", "A"],
    ["name", "Ayesha <script>"],
    ["email", "not-an-email"],
    ["email", `${"a".repeat(250)}@x.com`],
    ["password", "short"],
    ["password", "x".repeat(129)],
    ["dateOfBirth", "2005-02-30"],
    ["dateOfBirth", "14/03/2005"],
    ["countryCode", "Pakistan"],
    ["acceptTerms", false],
  ])("rejects %s = %j with a field error", (field, value) => {
    const result = signUpSchema.safeParse({ ...valid, [field]: value });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path[0]).toBe(field);
  });

  it("does not trim passwords (spaces are part of the password)", () => {
    expect(signInSchema.parse({ email: "a@b.co", password: "  spaced  " }).password).toBe("  spaced  ");
  });

  it("works out age on the app clock's date in Pakistan, counting birthdays exactly", () => {
    expect(ageOn("2013-11-19", new Date("2026-11-19T00:00:00Z"))).toBe(13);
    expect(ageOn("2013-11-20", new Date("2026-11-19T18:59:59Z"))).toBe(12); // 23:59:59 in Pakistan
    expect(ageOn("2013-11-20", new Date("2026-11-19T19:00:00Z"))).toBe(13); // midnight in Pakistan: the birthday has started
    expect(ageOn("2008-02-29", new Date("2026-02-28T12:00:00Z"))).toBe(17);
  });
});
