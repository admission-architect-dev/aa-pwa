import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { AssistantBubble, AssistantLimitNotice } from "./assistant-message";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

describe("assistant messages", () => {
  it("renders answers as text, never HTML", () => {
    const html = renderToStaticMarkup(<AssistantBubble reply={{ status: "answered", answer: '<img src=x onerror="alert(1)"> **bold**', citations: [] }} />);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
    expect(html).toContain("**bold**");
  });

  it("shows only citation links from the reply", () => {
    const html = renderToStaticMarkup(
      <AssistantBubble reply={{ status: "answered", answer: "See https://evil.example", citations: [{ title: "Fake guide", href: "/guides/fake-guide" }] }} />,
    );
    expect(html).toContain('href="/guides/fake-guide"');
    expect(html).toContain("Fake guide");
    expect(html).not.toContain('href="https://evil.example"');
  });

  it("shows a sign-up prompt at the limit for guests only", () => {
    expect(renderToStaticMarkup(<AssistantLimitNotice message="Limit reached" signedIn={false} />)).toContain('href="/register"');
    expect(renderToStaticMarkup(<AssistantLimitNotice message="Limit reached" signedIn />)).not.toContain('href="/register"');
  });

  it.each(["unknown", "unavailable"] as const)("offers a counsellor when %s", (status) => {
    const html = renderToStaticMarkup(<AssistantBubble reply={{ status, answer: "Fake fallback", citations: [] }} />);
    expect(html).toContain('href="/contact?utm_source=assistant"');
  });

  it("labels a general answer and points to official sources and a counsellor", () => {
    const html = renderToStaticMarkup(<AssistantBubble reply={{ status: "general", answer: "Fake general answer", citations: [] }} />);
    expect(html).toContain("General answer, not from our guides");
    expect(html).toMatch(/official university or government website/);
    expect(html).toContain('href="/contact?utm_source=assistant"');
    expect(html).not.toContain("From our guides");
  });

  it("labels an answer from a guide with the guide's title (README: From our guide: …)", () => {
    const html = renderToStaticMarkup(<AssistantBubble reply={{ status: "answered", answer: "Steps…", citations: [{ title: "The UK Student visa, step by step", href: "/guides/uk-visa" }] }} />);
    expect(html).toContain("From our guide: The UK Student visa, step by step");
    expect(html).toContain('href="/guides/uk-visa"');
  });

  it("does not label an answer from a guide as general", () => {
    const html = renderToStaticMarkup(<AssistantBubble reply={{ status: "answered", answer: "Fake answer", citations: [{ title: "Fake guide", href: "/guides/fake-guide" }] }} />);
    expect(html).not.toContain("General answer");
  });
});
