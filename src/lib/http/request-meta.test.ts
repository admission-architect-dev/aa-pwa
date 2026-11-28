import { describe, expect, it } from "vitest";

import { geoHostFrom, resolveClientCountry, resolveClientIp, resolveRequestId } from "./request-meta";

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

describe("resolveClientCountry (AUTH-05, QA bug #3)", () => {
  const vercel = new Headers({ "x-vercel-ip-country": "pk" });
  const nfGeo = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64");

  it("trusts Vercel's country header only on Vercel", () => {
    expect(resolveClientCountry(vercel, "vercel")).toBe("PK");
    expect(resolveClientCountry(vercel, null)).toBeNull();
    expect(resolveClientCountry(vercel, "netlify")).toBeNull();
    expect(resolveClientCountry(new Headers({ "x-vercel-ip-country": "Pakistan" }), "vercel")).toBeNull();
  });

  it("reads Netlify's x-nf-geo (base64 JSON with country.code) on Netlify", () => {
    const headers = new Headers({ "x-nf-geo": nfGeo({ city: "Lahore", country: { code: "PK", name: "Pakistan" } }) });
    expect(resolveClientCountry(headers, "netlify")).toBe("PK");
    expect(resolveClientCountry(headers, "vercel")).toBeNull();
    expect(resolveClientCountry(headers, null)).toBeNull();
  });

  it("falls back to Netlify's x-country header", () => {
    expect(resolveClientCountry(new Headers({ "x-country": "ae" }), "netlify")).toBe("AE");
    expect(resolveClientCountry(new Headers({ "x-nf-geo": "not base64 json", "x-country": "GB" }), "netlify")).toBe("GB");
    expect(resolveClientCountry(new Headers({ "x-nf-geo": nfGeo({ country: { code: "<script>" } }) }), "netlify")).toBeNull();
    expect(resolveClientCountry(new Headers({ "x-country": "United Kingdom" }), "netlify")).toBeNull();
  });

  it("knows the host from runtime settings (Netlify functions get SITE_ID and SITE_NAME)", () => {
    expect(geoHostFrom({ VERCEL: "1" })).toBe("vercel");
    expect(geoHostFrom({ SITE_ID: "abc", SITE_NAME: "aa-pwa-staging" })).toBe("netlify");
    expect(geoHostFrom({ SITE_ID: "abc" })).toBeNull();
    expect(geoHostFrom({})).toBeNull();
  });
});

describe("resolveRequestId", () => {
  it("keeps a well-formed incoming id and replaces a malformed one", () => {
    expect(resolveRequestId(new Headers({ "x-request-id": "web-1234abcd" }))).toBe("web-1234abcd");
    expect(resolveRequestId(new Headers({ "x-request-id": "bad id\n" }))).not.toBe("bad id\n");
  });
});
