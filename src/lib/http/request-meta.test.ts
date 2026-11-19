import { describe, expect, it } from "vitest";

import { resolveClientCountry, resolveClientIp, resolveRequestId } from "./request-meta";

describe("resolveClientIp (risk A9)", () => {
  const headers = (xff: string) => new Headers({ "x-forwarded-for": xff });

  it("ignores X-Forwarded-For when no proxy is trusted", () => {
    expect(resolveClientIp(headers("1.2.3.4"), 0)).toBeNull();
  });

  it("takes the address added by the trusted proxy, not a spoofed left-most one", () => {
    expect(resolveClientIp(headers("6.6.6.6, 1.2.3.4"), 1)).toBe("1.2.3.4");
    expect(resolveClientIp(headers("6.6.6.6, 1.2.3.4, 10.0.0.1"), 2)).toBe("1.2.3.4");
  });

  it("rejects values that aren't IP addresses", () => {
    expect(resolveClientIp(headers("<script>"), 1)).toBeNull();
    expect(resolveClientIp(new Headers(), 1)).toBeNull();
  });
});

describe("resolveClientCountry (AUTH-05)", () => {
  const headers = new Headers({ "x-vercel-ip-country": "pk" });
  it("trusts Vercel's country header only on Vercel", () => {
    expect(resolveClientCountry(headers, true)).toBe("PK");
    expect(resolveClientCountry(headers, false)).toBeNull();
    expect(resolveClientCountry(new Headers({ "x-vercel-ip-country": "Pakistan" }), true)).toBeNull();
  });
});

describe("resolveRequestId", () => {
  it("keeps a well-formed incoming id and replaces a malformed one", () => {
    expect(resolveRequestId(new Headers({ "x-request-id": "web-1234abcd" }))).toBe("web-1234abcd");
    expect(resolveRequestId(new Headers({ "x-request-id": "bad id\n" }))).not.toBe("bad id\n");
  });
});
