import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { StudentFormSummary } from "../server/client-forms";
import { StudentFormList } from "./student-form-list";

const item = (overrides: Partial<StudentFormSummary>): StudentFormSummary => ({ templateKey: "client-service-agreement", title: "Client Service Agreement", formNumber: "Client Form 02", summary: "Summary.", ready: true, form: null, ...overrides });
const html = (overrides: Partial<StudentFormSummary>) => renderToStaticMarkup(<StudentFormList forms={[item(overrides)]} />);

describe("Forms to sign, for a student (R149)", () => {
  it("offers a finished form for signing", () => {
    expect(html({})).toContain("Fill in and sign");
    expect(html({})).toContain('href="/documents/forms/client-service-agreement"');
  });

  it("shows an unfinished form as not ready, with no link to sign it", () => {
    const page = html({ ready: false });
    expect(page).toContain("Not ready yet");
    expect(page).toContain("isn&#x27;t ready to sign yet");
    expect(page).not.toContain("Fill in and sign");
    expect(page).not.toContain("href=");
  });

  it("keeps a form signed earlier open to read when the current version is unfinished", () => {
    const page = html({ ready: false, form: { id: "abc", status: "completed", paused: false } });
    expect(page).toContain('href="/documents/forms/signed/abc"');
    expect(page).toContain("Signed by everyone");
    expect(page).not.toContain("Not ready yet");
  });

  it("says when a started form is paused", () => {
    const page = html({ ready: false, form: { id: "abc", status: "awaiting_staff", paused: true } });
    expect(page).toContain("Paused");
    expect(page).toContain('href="/documents/forms/signed/abc"');
    expect(page).not.toContain("Waiting for Admission Architect");
  });
});
