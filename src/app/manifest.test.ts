import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import manifest from "./manifest";

/** Width and height from a PNG's IHDR header. */
function pngSize(path: string): [number, number] {
  const bytes = readFileSync(path);
  expect(bytes.subarray(1, 4).toString("latin1")).toBe("PNG");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

describe("installable app icons (PWA, 2026-11-28)", () => {
  it("lists PNG icons at 192 and 512 px plus a maskable one, and each file exists at that size", () => {
    const icons = manifest().icons ?? [];
    const pngs = icons.filter((icon) => icon.type === "image/png");
    expect(pngs.map((icon) => `${icon.sizes} ${icon.purpose}`)).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
    for (const icon of pngs) {
      const [width] = String(icon.sizes).split("x").map(Number);
      expect(pngSize(`public${icon.src}`)).toEqual([width, width]);
    }
  });

  it("has a 180 px home-screen icon for iPhone (iOS ignores SVG icons)", () => {
    expect(existsSync("src/app/apple-icon.png")).toBe(true);
    expect(pngSize("src/app/apple-icon.png")).toEqual([180, 180]);
  });
});
