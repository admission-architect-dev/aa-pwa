import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { youtubeVideoId } from "../utils/youtube";
import { ArticleBody } from "./article-body";

const render = (body: string) => renderToStaticMarkup(<ArticleBody markdown={body} />);

describe("ArticleBody (CMS-01)", () => {
  it("renders Markdown: bold, lists, tables and links", () => {
    const html = render("Some **bold** text.\n\n- one\n- two\n\n| City | Rent |\n|---|---|\n| London | High |\n\n[Contact](/contact)");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<li>one</li>");
    expect(html).toContain("<td");
    expect(html).toMatch(/<a href="\/contact"[^>]*>Contact<\/a>/);
  });

  it("drops raw HTML instead of rendering it", () => {
    const html = render('Hello <script>alert(1)</script> <img src=x onerror="alert(2)"> <iframe src="https://evil.example"></iframe>\n\n<div onclick="x()">hi</div>');
    // Ignore our own wrapper <div>; only what came from the article matters.
    const inner = html.replace(/^<div class="[^"]*">/, "").replace(/<\/div>$/, "");
    expect(inner).not.toMatch(/<script|<img|<iframe|onerror|onclick|<div/i);
    expect(inner).toContain("Hello");
  });

  it("removes dangerous link targets", () => {
    const html = render("[a](javascript:alert(1)) [b](data:text/html;base64,PHNjcmlwdD4=) [c](vbscript:x)");
    expect(html).not.toMatch(/javascript:|data:text|vbscript:/i);
  });

  it("allows only web, email and relative links", () => {
    const html = render("[a](irc://example.com/room) [b](xmpp:me@example.com) [c](mailto:hello@example.com) [d](/guides)");
    expect(html).not.toMatch(/irc:|xmpp:/i);
    expect(html).toContain('href="mailto:hello@example.com"');
    expect(html).toContain('href="/guides"');
  });

  it("refuses protocol-relative links", () => {
    const html = render("[a](//evil.example/x) [b](/\\evil.example/y)");
    expect(html).not.toContain("evil.example");
  });

  it("keeps custom link text instead of turning it into a video", () => {
    const html = render("[Watch our walkthrough](https://youtu.be/dQw4w9WgXcQ)");
    expect(html).not.toContain("<iframe");
    expect(html).toContain("Watch our walkthrough");
  });

  it("does not render Markdown images", () => {
    expect(render("![tracker](https://evil.example/pixel.png)")).not.toContain("<img");
  });

  it("opens external links safely and keeps the page's only h1 as the title", () => {
    const html = render("# Heading\n\n[site](https://example.com)");
    expect(html).not.toContain("<h1");
    expect(html).toContain("<h2");
    expect(html).toContain('rel="noopener noreferrer nofollow"');
  });

  it("embeds YouTube only from a bare link on its own line, via youtube-nocookie", () => {
    const embedded = render("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(embedded).toContain('src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"');
    expect(embedded).toContain("sandbox=");
    expect(render("Watch https://www.youtube.com/watch?v=dQw4w9WgXcQ today")).not.toContain("<iframe");
    expect(render("https://vimeo.com/123456")).not.toContain("<iframe");
  });
});

describe("youtubeVideoId", () => {
  it("accepts only approved YouTube URLs with a valid ID", () => {
    expect(youtubeVideoId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeVideoId("https://www.youtube.com/embed/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeVideoId("http://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(youtubeVideoId("https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(youtubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ%22onload%3D")).toBeNull();
    expect(youtubeVideoId("https://www.youtube.com/watch?v=short")).toBeNull();
  });
});
