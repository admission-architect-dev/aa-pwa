import { describe, expect, it } from "vitest";

import { completedAgreement } from "../../../tests/helpers/client-form-templates";
import { blanksIn, isReadyToSign, unfinishedForms } from "./readiness";
import { CLIENT_SERVICE_AGREEMENT, CLIENT_SERVICE_AGREEMENT_V1, type ClientFormTemplate, DATA_PROTECTION_CONSENT, GOVERNING_LAW_TBC, REFUND_TERMS_TBC, REGISTERED_BUSINESS_TBC } from "./templates";

describe("forms with unfilled wording (R149)", () => {
  it("finds the agreement's three blanks in both versions", () => {
    for (const template of [CLIENT_SERVICE_AGREEMENT_V1, CLIENT_SERVICE_AGREEMENT]) {
      expect([...blanksIn(template)].sort()).toEqual([REGISTERED_BUSINESS_TBC, REFUND_TERMS_TBC, GOVERNING_LAW_TBC].sort());
      expect(isReadyToSign(template)).toBe(false);
    }
  });

  it("the consent form has no blanks", () => {
    expect(blanksIn(DATA_PROTECTION_CONSENT)).toEqual([]);
    expect(isReadyToSign(DATA_PROTECTION_CONSENT)).toBe(true);
  });

  it("a completed version is ready, even if the old list of blanks was left behind", () => {
    expect(isReadyToSign(completedAgreement(3))).toBe(true);
    expect(isReadyToSign({ ...completedAgreement(3), toBeConfirmed: CLIENT_SERVICE_AGREEMENT.toBeConfirmed })).toBe(true);
  });

  const consent = DATA_PROTECTION_CONSENT;
  const cases: [string, Partial<ClientFormTemplate>][] = [
    ["intro", { intro: "Between us, [address TBC], and you." }],
    ["summary", { summary: "Fees to be confirmed" }],
    ["a field label", { fields: [{ key: "x", label: "[label to be confirmed]", required: true, max: 10 }] }],
    ["a paragraph", { blocks: [{ heading: "Law", paragraphs: ["The law is To Be Confirmed."] }] }],
    ["a bullet", { blocks: [{ heading: "Law", bullets: ["[refunds TBC]"] }] }],
    ["a consent", { consents: [{ key: "agree", required: true, label: "I agree to [terms to be confirmed]" }] }],
    ["the programme note", { choice: { heading: "Programme", note: "Prices TBC", options: [] } }],
    ["a programme's fee", { choice: { heading: "Programme", note: "", options: [{ key: "a", label: "A", fee: "[to be confirmed]", payment: "Now" }] } }],
  ];
  it.each(cases)("spots a blank nobody listed, in %s", (_where, change) => {
    expect(isReadyToSign({ ...consent, ...change, toBeConfirmed: [] })).toBe(false);
  });

  it("spots a listed blank that doesn't say 'to be confirmed'", () => {
    expect(blanksIn({ ...consent, intro: "Between us, [ADDRESS], and you.", toBeConfirmed: ["[ADDRESS]"] })).toEqual(["[ADDRESS]"]);
  });

  it("tells staff which current forms are unfinished and what is missing", () => {
    expect(unfinishedForms([consent, CLIENT_SERVICE_AGREEMENT])).toEqual([
      { title: "Client Service Agreement", missing: ["registered business name and address", "refund terms", "governing law and courts"] },
    ]);
    expect(unfinishedForms([consent, completedAgreement(3)])).toEqual([]);
  });
});
