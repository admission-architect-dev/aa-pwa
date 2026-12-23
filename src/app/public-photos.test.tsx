import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/auth/server/join-link", () => ({ getJoinLink: () => ({ href: "/register", label: "Get started", signUpOpen: true }) }));

import { AboutPage } from "@/features/content/components/about-sections";
import { HomeCallToAction } from "@/features/content/components/home-call-to-action";
import { HomeFaq } from "@/features/content/components/home-faq";
import { HomeHero } from "@/features/content/components/home-hero";
import { HomeHowItWorks } from "@/features/content/components/home-how-it-works";
import { HomeMadeForYou } from "@/features/content/components/home-made-for-you";
import { HomeMentors } from "@/features/content/components/home-mentors";
import { VirtualInternshipsPage } from "@/features/content/components/internship-pages";
import { DestinationFromParams } from "@/features/destinations/components/destination-page";
import { DESTINATIONS } from "@/features/destinations/data/destinations";

const ROOT = process.cwd();
const PUBLISHED = DESTINATIONS.filter((destination) => destination.published);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [file] : [];
  });
}

/** Photos shown larger than a circle or thumbnail (200px): sizes in vw, or in more px than that. */
function largePhotos(html: string): string[] {
  return [...html.matchAll(/<img [^>]*>/g)].flatMap(([tag]) => {
    const sizes = /\bsizes="([^"]*)"/.exec(tag)?.[1] ?? "100vw";
    const shown = sizes.split(",").map((part) => part.trim().split(" ").at(-1)!);
    const large = shown.some((size) => size.endsWith("vw") || parseInt(size, 10) > 200);
    const src = /aa-[A-Za-z0-9-]+\.jpg/.exec(tag)?.[0];
    return large && src ? [src] : [];
  });
}

describe("photos on the public website", () => {
  it("every image and video path in the code exists in public/", () => {
    const paths = new Set(sourceFiles(path.join(ROOT, "src")).flatMap((file) => readFileSync(file, "utf8").match(/\/(?:images|videos)\/[\w./-]+\.(?:jpg|jpeg|png|webp|svg|mp4)/g) ?? []));
    expect(paths.size).toBeGreaterThan(30);
    expect([...paths].filter((file) => !existsSync(path.join(ROOT, "public", file)))).toEqual([]);
  });

  /** The country cards on Home and /study-in are left out: they show the photo of the page they open. */
  it("no photo is used as a large photo in two places", async () => {
    const places: Record<string, ReactNode> = {
      home: [HomeHero, HomeMadeForYou, HomeHowItWorks, HomeMentors, HomeFaq, HomeCallToAction].map((Section, index) => <Section key={index} />),
      about: <AboutPage />,
      internships: <VirtualInternshipsPage />,
    };
    for (const { slug } of PUBLISHED) places[slug] = await DestinationFromParams({ params: Promise.resolve({ country: slug }) });

    const used = new Map<string, string[]>();
    for (const [place, node] of Object.entries(places)) {
      const photos = largePhotos(renderToStaticMarkup(node));
      expect(photos.length, `${place} has large photos`).toBeGreaterThan(0);
      for (const photo of photos) used.set(photo, [...(used.get(photo) ?? []), place]);
    }
    expect([...used].filter(([, where]) => where.length > 1)).toEqual([]);
  });

  it("every published destination has its own main, circle and band photo", () => {
    const circles = PUBLISHED.map((destination) => destination.circleImage?.src);
    expect(circles).not.toContain(undefined);
    expect(new Set(circles).size).toBe(PUBLISHED.length);
    expect(new Set(PUBLISHED.map((destination) => destination.heroImage.src)).size).toBe(PUBLISHED.length);
    for (const { slug, circleImage, lifeBand } of PUBLISHED) {
      expect(circleImage?.alt, slug).not.toBe("");
      expect(Boolean(lifeBand.video) !== Boolean(lifeBand.photo), `${slug} has a band video or a band photo`).toBe(true);
    }
  });

  it("never says the man in the About photo, a stock photo, is one of our team", () => {
    const tag = /<img [^>]*aa-team\.jpg[^>]*>/.exec(renderToStaticMarkup(<AboutPage />))![0];
    expect(/alt="([^"]*)"/.exec(tag)![1]).not.toMatch(/\b(our|team|mentor|counsellor|founder|colleagues)\b/i);
  });
});
