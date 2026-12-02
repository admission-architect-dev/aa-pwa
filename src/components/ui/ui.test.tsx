import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ArchImage } from "./arch-image";
import { buttonClassName } from "./button";
import { Card } from "./card";
import { Input } from "./fields";
import { SectionHeader } from "./section-header";
import { StatusPill } from "./status-pill";

describe("buttonClassName", () => {
  it("is at least 44 px tall at every size (touch target)", () => {
    expect(buttonClassName()).toContain("min-h-11");
    expect(buttonClassName({ size: "lg" })).toContain("min-h-13");
  });

  it("has the navy primary, outline secondary and gold-on-navy variants", () => {
    expect(buttonClassName()).toContain("bg-brand");
    expect(buttonClassName({ variant: "secondary" })).toContain("border-line-strong");
    expect(buttonClassName({ variant: "gold" })).toContain("bg-accent text-brand");
  });
});

describe("StatusPill", () => {
  it.each([
    ["success", "Approved", "✓"],
    ["warning", "In review", "◷"],
    ["danger", "Needs you", "!"],
    ["neutral", "Not started", "•"],
  ] as const)("%s shows its word, with the symbol hidden from screen readers", (tone, word, symbol) => {
    const html = renderToStaticMarkup(<StatusPill tone={tone}>{word}</StatusPill>);
    expect(html).toContain(word);
    expect(html).toContain(`<span aria-hidden="true">${symbol}</span>`);
  });
});

describe("SectionHeader", () => {
  it("renders the eyebrow in deep gold and an h2 with the given id", () => {
    const html = renderToStaticMarkup(<SectionHeader id="faq-title" eyebrow="Questions" title="Good to know." />);
    expect(html).toMatch(/<p class="[^"]*text-gold-ink[^"]*">Questions<\/p>/);
    expect(html).toMatch(/<h2 id="faq-title"[^>]*>Good to know\.<\/h2>/);
  });

  it("can render the page's h1", () => {
    expect(renderToStaticMarkup(<SectionHeader id="t" eyebrow="E" title="T" as="h1" />)).toContain("<h1");
  });
});

describe("ArchImage", () => {
  it("cuts the photo to the arch and keeps the alt text", () => {
    const html = renderToStaticMarkup(<ArchImage src="/images/aa-heroW.jpg" alt="Smiling student" sizes="50vw" />);
    expect(html).toContain("rounded-arch");
    expect(html).toContain('alt="Smiling student"');
  });
});

describe("Card", () => {
  it("renders as the requested element", () => {
    expect(renderToStaticMarkup(<Card as="li">x</Card>)).toMatch(/^<li class="rounded-card/);
  });
});

describe("Input (TextField)", () => {
  it("still wires hint and error to the input for screen readers", () => {
    const html = renderToStaticMarkup(<Input name="email" label="Email" hint="We never share it" error="Enter your email." />);
    expect(html).toContain('<label for="field-email"');
    expect(html).toContain('aria-describedby="field-email-hint field-email-error"');
    expect(html).toContain('aria-invalid="true"');
  });
});
