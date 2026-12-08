import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BackgroundVideo } from "./background-video";

const html = renderToStaticMarkup(<BackgroundVideo src="/videos/aa-hero-reel.mp4" poster="/images/aa-hero-poster.jpg" />);
const video = html.match(/<video[^>]*>/)?.[0] ?? "";

describe("BackgroundVideo", () => {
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

  it("names the video in its control when given a label", () => {
    const named = renderToStaticMarkup(<BackgroundVideo src="/videos/aa-london-reel.mp4" poster="/images/aa-london-poster.jpg" label="London video" />);
    expect(named).toMatch(/(Play|Pause) London video<\/button>/);
  });
});
