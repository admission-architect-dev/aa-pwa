import { describe, expect, it } from "vitest";

import { expiredCookieOptions } from "./cookie-jar";

describe("expiring cookies", () => {
  it("keeps Secure on __Secure- and __Host- cookies, or browsers ignore the deletion (RFC 6265bis prefixes)", () => {
    expect(expiredCookieOptions("__Secure-aa.session_token")).toEqual({ httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
    expect(expiredCookieOptions("__Host-anything").secure).toBe(true);
  });

  it("doesn't require Secure for unprefixed cookies (local http development)", () => {
    expect(expiredCookieOptions("aa.session_token")).toEqual({ httpOnly: true, secure: false, sameSite: "lax", path: "/", maxAge: 0 });
  });
});
