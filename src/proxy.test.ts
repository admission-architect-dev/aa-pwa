import { readdirSync } from "node:fs";

import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { isSignedInArea, proxy } from "./proxy";

describe("QA #35: signed-out visitors keep the page they wanted", () => {
  it("covers every student portal section", () => {
    const sections = readdirSync("src/app/(portal)", { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => `/${entry.name}`);
    expect(sections.filter((section) => !isSignedInArea(section))).toEqual([]);
  });

  it("leaves public pages alone", () => {
    for (const path of ["/", "/about", "/study-in/uk", "/login", "/guides/x", "/dashboards-are-public-name"]) expect(isSignedInArea(path)).toBe(false);
  });

  it("sends a signed-out visitor to log in with the page as next", async () => {
    const response = await proxy(new NextRequest("https://theadmissionarchitect.com/university-finder?country=GB"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://theadmissionarchitect.com/login?next=%2Funiversity-finder%3Fcountry%3DGB");
  });

  it("lets a request with a session cookie through to the page's own check", async () => {
    const response = await proxy(new NextRequest("https://theadmissionarchitect.com/dashboard", { headers: { cookie: "aa.session_token=abc.def" } }));
    expect(response.headers.get("location")).toBeNull();
  });
});

describe("decision #9: the staging password runs before the login redirect", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("asks for the staging password before revealing that a page needs login", async () => {
    vi.stubEnv("STAGING_PASSWORD", "correct-horse-battery");
    const response = await proxy(new NextRequest("https://staging.example.com/dashboard"));
    expect(response.status).toBe(401);
    expect(response.headers.get("location")).toBeNull();
  });

  it("with the right password, still sends a signed-out visitor to log in", async () => {
    vi.stubEnv("STAGING_PASSWORD", "correct-horse-battery");
    const authorization = `Basic ${btoa("staff:correct-horse-battery")}`;
    const response = await proxy(new NextRequest("https://staging.example.com/dashboard", { headers: { authorization } }));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://staging.example.com/login?next=%2Fdashboard");
  });
});
