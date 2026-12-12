import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PublicFooter } from "./public-footer";

const html = renderToStaticMarkup(<PublicFooter />);

describe("PublicFooter (approved compact footer)", () => {
  it.each([
    "https://www.instagram.com/theadmissionarchitect/",
    "https://www.linkedin.com/company/the-admission-architect/",
    "https://www.facebook.com/TheAdmissionArchitect/",
    "https://www.tiktok.com/@theadmissionarchitect",
  ])("links to %s in a new tab, safely", (href) => {
    expect(html).toContain(`<a href="${href}" target="_blank" rel="noopener noreferrer" aria-label="The Admission Architect on `);
  });

  it("shows email, phone and WhatsApp", () => {
    expect(html).toContain('href="mailto:info@theadmissionarchitect.com"');
    expect(html).toContain('href="tel:+923397114725"');
    expect(html).toContain('href="https://wa.me/923397114725"');
  });

  it("keeps the policy links on every public page (SRD 5.4)", () => {
    for (const href of ["/terms", "/privacy", "/privacy#cookies"]) expect(html).toContain(`href="${href}"`);
  });

  it("has Services, Resources and Company columns, and one Destinations link to the hub instead of a country list", () => {
    for (const title of ["Services", "Resources", "Company"]) expect(html).toContain(`aria-label="${title}"`);
    expect(html).not.toContain('aria-label="Destinations"');
    expect(html.match(/href="\/study-in"[^>]*>Destinations<\/a>/g)).toHaveLength(1);
    expect(html).not.toMatch(/href="\/study-in\/[a-z]/);
  });

  it("shows the brand copyright line", () => {
    expect(html).toContain("© The Admission Architect</p>");
  });

  it("puts WhatsApp on the same line, right after the phone number", () => {
    const line = html.match(/<p[^>]*data-testid="footer-phone-line"[^>]*>(.*?)<\/p>/)?.[1] ?? "";
    expect(line).toMatch(/href="tel:\+923397114725"[^>]*>\+92 339 7114725<\/a><a href="https:\/\/wa\.me\/923397114725"[^>]*>WhatsApp us<\/a>$/);
  });

  it("has no placeholder links", () => {
    expect(html).not.toContain('href="#"');
  });
});
