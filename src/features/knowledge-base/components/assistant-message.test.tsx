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
});
