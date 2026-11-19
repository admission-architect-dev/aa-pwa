import { createHash } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { isPasswordBreached } from "./breached-password";

const sha1 = (value: string) => createHash("sha1").update(value).digest("hex").toUpperCase();

describe("AUTH-01: breached-password check (k-anonymity, fails open)", () => {
  it("sends only the 5-character hash prefix, with padding", async () => {
    const fetchImpl = vi.fn(async () => new Response("0000000000000000000000000000000000A:0\n"));
    await isPasswordBreached("correct horse battery", { fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${sha1("correct horse battery").slice(0, 5)}`);
    expect(url).not.toContain("correct");
    expect(new Headers(init.headers).get("add-padding")).toBe("true");
  });

  it("reports a leaked password, and ignores padding rows with count 0", async () => {
    const suffix = sha1("password123").slice(5);
    const leaked = vi.fn(async () => new Response(`${suffix}:12345\r\nABC:1`));
    expect(await isPasswordBreached("password123", { fetchImpl: leaked })).toBe(true);
    const padded = vi.fn(async () => new Response(`${suffix}:0`));
    expect(await isPasswordBreached("password123", { fetchImpl: padded })).toBe(false);
  });

  it("fails open and logs when the service is down", async () => {
    const log = vi.fn();
    const down = vi.fn(async () => {
      throw new Error("network down");
    });
    expect(await isPasswordBreached("whatever-password", { fetchImpl: down, log })).toBe(false);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("auth.breached_check_unavailable"));
    const error = vi.fn(async () => new Response("", { status: 503 }));
    expect(await isPasswordBreached("whatever-password", { fetchImpl: error, log })).toBe(false);
  });
});
