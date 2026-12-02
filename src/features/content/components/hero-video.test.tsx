import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HeroVideo } from "./hero-video";

const html = renderToStaticMarkup(<HeroVideo src="/videos/aa-hero-reel.mp4" poster="/images/aa-hero-poster.jpg" />);
const video = html.match(/<video[^>]*>/)?.[0] ?? "";

describe("HeroVideo", () => {
  it("never autoplays from markup, so reduced-motion visitors only see the poster", () => {
    expect(video).not.toMatch(/autoplay/i);
    expect(video).toContain('poster="/images/aa-hero-poster.jpg"');
  });

  it("loops inline, silently, and is hidden from screen readers", () => {
    expect(video).toMatch(/\bloop\b/);
    expect(video).toMatch(/playsinline/i);
    expect(video).toMatch(/\bmuted\b/);
    expect(video).toContain('aria-hidden="true"');
  });

  it("has a visible play/pause control", () => {
    expect(html).toMatch(/<button type="button"[^>]*>.*(Play|Pause) background video<\/button>/);
  });
});
