import { describe, expect, it } from "vitest";

import { enquirySchema, waitlistSchema } from "./lead.schema";

const enquiry = {
  name: " Ayesha Khan ",
  email: " Ayesha@Example.com ",
  phone: "",
  destination: "UK",
  level: "Masters",
  message: "Hello <b>there</b><script>alert(1)</script>",
  contactConsent: true,
  marketingConsent: false,
  turnstileToken: "token",
};

describe("LEAD-01 enquiry rules", () => {
  it("normalises input and strips HTML from the message", () => {
    expect(enquirySchema.parse(enquiry)).toMatchObject({
      name: "Ayesha Khan",
      email: "ayesha@example.com",
      phone: undefined,
      message: "Hello there",
    });
  });

  it.each([
    ["destination", "Mars"],
    ["level", "Diploma"],
    ["message", "x".repeat(2001)],
    ["message", "<script>only tags</script>"],
    ["phone", "03001234567"],
    ["contactConsent", false],
    ["turnstileToken", ""],
  ])("rejects %s = %j", (field, value) => {
    const result = enquirySchema.safeParse({ ...enquiry, [field]: value });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path[0]).toBe(field);
  });
});

describe("waitlist rules", () => {
  it("needs only name, email, destination and consents", () => {
    const parsed = waitlistSchema.parse({
      name: "Bilal",
      email: "bilal@example.com",
      destination: "Canada",
      contactConsent: true,
      marketingConsent: true,
      turnstileToken: "token",
    });
    expect(parsed.destination).toBe("Canada");
  });
});
