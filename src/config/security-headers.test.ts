import { describe, expect, it } from "vitest";

import nextConfig from "../../next.config";
import { dailyDomainFrom } from "./video";

const PAGES = "/((?!workers/).*)";
const DAILY = "https://admissionarchitect.daily.co";

async function headerFor(source: string, key: string): Promise<string> {
  const rules = (await nextConfig.headers?.()) ?? [];
  const rule = rules.find((r) => r.source === source);
  const header = rule?.headers.find((h) => h.key === key);
  if (!header) throw new Error(`No ${key} on ${source}`);
  return header.value;
}

const permissionsPolicyFor = (source: string) => headerFor(source, "Permissions-Policy");

function directive(policy: string, name: string): string[] {
  const found = policy.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name} `));
  return found ? found.split(/\s+/).slice(1) : [];
}

describe("SPEAK-01 / QA bug #4: Permissions-Policy lets our own pages use the microphone", () => {
  it("allows the microphone for this site (Speaking AI records answers) and the Daily call frame only", async () => {
    const policy = await permissionsPolicyFor(PAGES);
    expect(policy).toContain(`microphone=(self "${DAILY}")`);
    expect(policy).not.toContain("microphone=()");
    expect(policy).not.toContain("microphone=*");
  });

  it("keeps location and payment off", async () => {
    const policy = await permissionsPolicyFor(PAGES);
    for (const feature of ["geolocation=()", "payment=()"]) expect(policy).toContain(feature);
  });
});

describe("BOOK-05 video calls: Daily is allowed and nothing broader", () => {
  it("Permissions-Policy allows camera, microphone and screen sharing for our origin and our Daily domain only", async () => {
    const policy = await permissionsPolicyFor(PAGES);
    for (const feature of ["camera", "microphone", "display-capture"]) {
      const value = policy.split(",").map((part) => part.trim()).find((part) => part.startsWith(`${feature}=`));
      expect(value, feature).toBe(`${feature}=(self "${DAILY}")`);
    }
    expect(policy).not.toMatch(/\*/);
  });

  it("CSP frames only our Daily domain, not every daily.co room or other video sites", async () => {
    const csp = await headerFor(PAGES, "Content-Security-Policy");
    expect(directive(csp, "frame-src")).toEqual(["https://challenges.cloudflare.com", "https://www.youtube-nocookie.com", DAILY]);
    expect(csp).not.toContain("*.daily.co");
    expect(csp).not.toContain("meet.jit.si");
  });

  it("CSP adds no script, connect, media or worker sources for Daily (Prebuilt runs inside its own frame)", async () => {
    const csp = await headerFor(PAGES, "Content-Security-Policy");
    for (const name of ["script-src", "connect-src", "media-src", "worker-src", "default-src"]) {
      expect(directive(csp, name).join(" "), name).not.toMatch(/daily|wss:|\*/);
    }
    expect(directive(csp, "default-src")).toEqual(["'self'"]);
    expect(directive(csp, "worker-src")).toEqual(["'self'"]);
    expect(directive(csp, "frame-ancestors")).toEqual(["'none'"]);
  });

  it("code-runner workers keep their own policy without Daily", async () => {
    const csp = await headerFor("/workers/:path*", "Content-Security-Policy");
    expect(csp).not.toContain("daily");
  });

  it("DAILY_DOMAIN only ever names one daily.co subdomain (anything else falls back to ours)", () => {
    expect(dailyDomainFrom(undefined)).toBe("admissionarchitect.daily.co");
    expect(dailyDomainFrom(" Team-2.daily.co ")).toBe("team-2.daily.co");
    for (const bad of ["*.daily.co", "evil.com", "a.b.daily.co", "admissionarchitect.daily.co.evil.com", "https://x.daily.co"]) {
      expect(dailyDomainFrom(bad), bad).toBe("admissionarchitect.daily.co");
    }
  });
});
