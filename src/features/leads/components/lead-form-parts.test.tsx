import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ConsentFields } from "./lead-form-parts";

describe("LEAD-04 consent fields", () => {
  it("QA pass 2: contact consent is required visibly and natively; marketing stays optional and unticked", () => {
    const html = renderToStaticMarkup(<ConsentFields idPrefix="waitlist" />);
    const [contact, marketing] = html.split('name="marketingConsent"');
    expect(contact).toMatch(/<input type="checkbox" required=""[^>]*name="contactConsent"/);
    expect(contact).toContain("Required.");
    expect(marketing).not.toContain("required");
    expect(html).not.toContain("checked");
  });
});
