import { describe, expect, it } from "vitest";

import nextConfig from "../../next.config";

async function permissionsPolicyFor(source: string): Promise<string> {
  const rules = (await nextConfig.headers?.()) ?? [];
  const rule = rules.find((r) => r.source === source);
  const header = rule?.headers.find((h) => h.key === "Permissions-Policy");
  if (!header) throw new Error(`No Permissions-Policy on ${source}`);
  return header.value;
}

describe("SPEAK-01 / QA bug #4: Permissions-Policy lets our own pages use the microphone", () => {
  it("allows the microphone for this site only (Speaking AI records answers)", async () => {
    const policy = await permissionsPolicyFor("/((?!workers/).*)");
    expect(policy).toContain("microphone=(self)");
    expect(policy).not.toContain("microphone=()");
  });

  it("keeps camera, screen capture, location and payment off", async () => {
    const policy = await permissionsPolicyFor("/((?!workers/).*)");
    for (const feature of ["camera=()", "display-capture=()", "geolocation=()", "payment=()"]) expect(policy).toContain(feature);
  });
});
