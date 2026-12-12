import { readFileSync, writeFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import robots from "@/app/robots";
import { allDestinations } from "@/features/destinations/lib";
import { config } from "@/proxy";

import { llmsText } from "./llms";

const FILE = "public/llms.txt";
const BASE = "https://theadmissionarchitect.com";

// Refresh the file after changing destinations: WRITE_LLMS_TXT=1 pnpm test src/lib/seo/llms.test.ts
if (process.env.WRITE_LLMS_TXT) writeFileSync(FILE, llmsText());

describe("/llms.txt", () => {
  it("matches the destination data (refresh with WRITE_LLMS_TXT=1)", () => {
    expect(readFileSync(FILE, "utf8")).toBe(llmsText());
  });

  it("opens with the one-line description, then links to the hub, every destination, guides, insights and the free tools", () => {
    const text = llmsText();
    expect(text.split("\n").find((line) => line.startsWith("> "))).toBe(
      "> Study-abroad guidance, tools and mentors for students applying to the UK, USA, Canada, Australia and Europe",
    );
    const links = [...text.matchAll(/\]\((https:[^)]+)\)/g)].map(([, url]) => url);
    expect(links).toEqual(
      expect.arrayContaining([
        `${BASE}/study-in`,
        ...allDestinations().map((destination) => `${BASE}/study-in/${destination.slug}`),
        `${BASE}/guides`,
        `${BASE}/insights`,
        `${BASE}/cost-calculator`,
        `${BASE}/ielts-sample`,
        `${BASE}/assistant`,
      ]),
    );
  });

  it("isn't blocked by robots.txt", () => {
    const rules = [robots().rules].flat();
    for (const rule of rules) for (const path of [rule.disallow ?? []].flat()) expect("/llms.txt".startsWith(path)).toBe(false);
  });

  it("isn't behind the staging password: the proxy skips it", () => {
    const matcher = new RegExp(`^${config.matcher[0]}$`);
    expect(matcher.test("/llms.txt")).toBe(false);
    expect(matcher.test("/about")).toBe(true);
  });
});
