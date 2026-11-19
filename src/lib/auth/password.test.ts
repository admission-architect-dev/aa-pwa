import { describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "./password";

describe("AUTH-01: Argon2id password hashing", () => {
  it("hashes with Argon2id and the OWASP parameters, salted per hash", async () => {
    const first = await hashPassword("a long enough passphrase");
    const second = await hashPassword("a long enough passphrase");
    expect(first).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(first).not.toBe(second);
  });

  it("verifies the right password and refuses the wrong one or a foreign hash", async () => {
    const stored = await hashPassword("a long enough passphrase");
    expect(await verifyPassword({ hash: stored, password: "a long enough passphrase" })).toBe(true);
    expect(await verifyPassword({ hash: stored, password: "a long enough passphrasE" })).toBe(false);
    expect(await verifyPassword({ hash: "salt:deadbeef", password: "a long enough passphrase" })).toBe(false);
  });
});
