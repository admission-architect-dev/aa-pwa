import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../server/actions", () => ({ searchUniversities: vi.fn(), explainUniversityResults: vi.fn(), addFavourite: vi.fn(), removeFavourite: vi.fn() }));

import { NO_GRADE_REASON } from "../matching";
import { FinderSearch, gradeCompared } from "./finder-search";

const render = (profileLevel: "masters" | null) => renderToStaticMarkup(<FinderSearch countries={["GB", "CA"]} savedIds={[]} profileLevel={profileLevel} />);

describe("FinderSearch", () => {
  it("preselects the profile's level and doesn't show the profile hint", () => {
    const html = render("masters");
    expect(html).toMatch(/<option value="masters" selected="">/);
    expect(html).not.toContain("add it to your profile");
  });

  it("without a profile level, starts on 'Choose a level' with a link to add it to the profile", () => {
    const html = render(null);
    expect(html).toMatch(/<option value="" selected="">Choose a level<\/option>/);
    expect(html).not.toContain("From my profile");
    expect(html).toMatch(/or <a [^>]*href="\/profile"[^>]*>add it to your profile<\/a>/);
  });

  it("shows countries as 44 px chips that still send the same form values", () => {
    const html = render(null);
    expect(html).toMatch(/<label class="[^"]*min-h-11[^"]*rounded-full[^"]*"><input type="checkbox" class="sr-only" name="countries" value="GB"\/>United Kingdom<\/label>/);
    expect(html.match(/name="countries"/g)).toHaveLength(2);
  });

  it("treats a result as having no fit when grades couldn't be compared", () => {
    expect(gradeCompared({ reasons: [NO_GRADE_REASON] })).toBe(false);
    expect(gradeCompared({ reasons: ["Your grades meet the stated requirement."] })).toBe(true);
  });
});
