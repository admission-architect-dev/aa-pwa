import { describe, expect, it } from "vitest";

import { base32Decode, base32Encode, newTotpSecret, otpauthUri, totpCode, verifyTotp } from "./totp";

// RFC 6238 Appendix B (SHA-1 seed). The RFC lists 8 digits; we use the last 6.
const RFC_SECRET = Buffer.from("12345678901234567890", "ascii");
const at = (seconds: number) => new Date(seconds * 1000);

describe("RBAC-04 TOTP (RFC 6238)", () => {
  it.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1234567890, "005924"],
    [2000000000, "279037"],
  ])("matches the RFC test vector at T=%i", (seconds, code) => {
    expect(totpCode(RFC_SECRET, Math.floor(seconds / 30))).toBe(code);
  });

  it("accepts the current code and one step either side (clock drift), returning the step", () => {
    const now = at(1234567890);
    const step = Math.floor(1234567890 / 30);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step), now, null)).toBe(step);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now, null)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), now, null)).toBe(step + 1);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2), now, null)).toBeNull();
  });

  it("refuses a code from a step already used (replay)", () => {
    const now = at(1234567890);
    const step = Math.floor(1234567890 / 30);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step), now, step)).toBeNull();
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now, step)).toBeNull();
  });

  it("refuses malformed codes, and accepts spaces people type", () => {
    const now = at(59);
    expect(verifyTotp(RFC_SECRET, "28708", now, null)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "abcdef", now, null)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "287 082", now, null)).toBe(1);
  });

  it("makes 20-byte secrets and base32 setup keys that round-trip", () => {
    const secret = newTotpSecret();
    expect(secret).toHaveLength(20);
    expect(base32Encode(Buffer.from("12345678901234567890"))).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(base32Decode(base32Encode(secret)).equals(secret)).toBe(true);
  });

  it("builds an otpauth link authenticator apps understand", () => {
    const uri = new URL(otpauthUri({ secret: RFC_SECRET, account: "haider@example.com", issuer: "Admission Architect" }));
    expect(uri.protocol).toBe("otpauth:");
    expect(uri.host).toBe("totp");
    expect(decodeURIComponent(uri.pathname)).toBe("/Admission Architect:haider@example.com");
    expect(uri.searchParams.get("secret")).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(uri.searchParams.get("issuer")).toBe("Admission Architect");
    expect(uri.searchParams.get("digits")).toBe("6");
    expect(uri.searchParams.get("period")).toBe("30");
  });
});
