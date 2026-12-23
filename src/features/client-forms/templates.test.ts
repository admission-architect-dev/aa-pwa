import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { CLIENT_FORM_KEYS, CLIENT_SERVICE_AGREEMENT, CLIENT_SERVICE_AGREEMENT_V1, templateFor } from "./templates";

describe("Client Service Agreement versions (R100)", () => {
  it("version 1 is word for word what people signed", () => {
    // Never update this value: a wording change is a new version.
    expect(createHash("sha256").update(JSON.stringify(CLIENT_SERVICE_AGREEMENT_V1)).digest("hex")).toBe("bb9ae4e0599d3bacd1f92a80aba0c50670b83ed27886e3e8e747978b60d90c43");
  });

  it("version 2 changes only the internship fee and the note", () => {
    const { choice: v1, ...sameInV1 } = CLIENT_SERVICE_AGREEMENT_V1;
    const { choice: v2, ...sameInV2 } = CLIENT_SERVICE_AGREEMENT;
    expect(sameInV2).toEqual({ ...sameInV1, version: 2 });
    expect(v2?.heading).toBe(v1.heading);
    expect(v2?.options).toEqual(v1.options.map((option) => (option.key === "internships" ? { ...option, fee: "120 USD per course" } : option)));
    expect(v2?.note).toBe(
      `${v1.note.replace(
        "USD prices apply to students outside Pakistan.",
        "USD prices apply to students outside Pakistan, except Virtual Internships, which cost 120 USD for all students.",
      )} If you pay for a Virtual Internship in Pakistani rupees, the amount is worked out at the bank exchange rate on the day of payment.`,
    );
  });

  it("finds the current version by default and an earlier one when asked", () => {
    expect(templateFor("client-service-agreement")).toBe(CLIENT_SERVICE_AGREEMENT);
    expect(templateFor("client-service-agreement", 2)).toBe(CLIENT_SERVICE_AGREEMENT);
    expect(templateFor("client-service-agreement", 1)).toBe(CLIENT_SERVICE_AGREEMENT_V1);
    expect(templateFor("client-service-agreement", 3)).toBeNull();
    expect(templateFor("data-protection-consent", 1)?.version).toBe(1);
    expect(templateFor("data-protection-consent", 2)).toBeNull();
    expect(templateFor("unknown")).toBeNull();
  });

  it("still lists each form once", () => {
    expect(CLIENT_FORM_KEYS).toEqual(["data-protection-consent", "client-service-agreement"]);
  });
});
