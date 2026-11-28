import { describe, expect, it } from "vitest";

import { openSecret, sealSecret } from "./secret-box";

const APP_SECRET = "x".repeat(40);

describe("secret box (TOTP secrets encrypted at rest)", () => {
  it("round-trips and never stores the plain secret", () => {
    const plain = Buffer.from("12345678901234567890");
    const sealed = sealSecret(plain, APP_SECRET);
    expect(sealed).not.toContain(plain.toString("base64"));
    expect(openSecret(sealed, APP_SECRET).equals(plain)).toBe(true);
  });

  it("uses a fresh nonce each time", () => {
    const plain = Buffer.from("same secret");
    expect(sealSecret(plain, APP_SECRET)).not.toBe(sealSecret(plain, APP_SECRET));
  });

  it("refuses a tampered value or the wrong app secret", () => {
    const sealed = sealSecret(Buffer.from("secret"), APP_SECRET);
    const parts = sealed.split(".");
    const body = Buffer.from(parts[2] ?? "", "base64url");
    body[0] = (body[0] ?? 0) ^ 1;
    const tampered = [parts[0], parts[1], body.toString("base64url"), parts[3]].join(".");
    expect(() => openSecret(tampered, APP_SECRET)).toThrow();
    expect(() => openSecret(sealed, "y".repeat(40))).toThrow();
  });

  it("QA bug #22: round-trips empty text (a ticket with no chat, or a blank assistant answer)", () => {
    const sealed = sealSecret(Buffer.alloc(0), APP_SECRET);
    expect(openSecret(sealed, APP_SECRET).length).toBe(0);
    const [version, nonce, , tag] = sealed.split(".");
    expect(() => openSecret([version, nonce, "", "A".repeat(tag?.length ?? 22)].join("."), APP_SECRET)).toThrow();
    expect(() => openSecret("v1..", APP_SECRET)).toThrow();
  });
});
