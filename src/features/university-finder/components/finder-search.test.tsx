import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../server/actions", () => ({ searchUniversities: vi.fn(), explainUniversityResults: vi.fn(), addFavourite: vi.fn(), removeFavourite: vi.fn() }));

import { HESA_CREDIT } from "../constants/university.constants";
import { FinderDataCredit, FinderSearch, fitHint, gradeCompared, resultsHeading } from "./finder-search";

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

  it("asks for grades only when the search had none; otherwise says entry details are missing (QA 17 Dec)", () => {
    const unrated = [{ fit: "unknown" as const }, { fit: "unknown" as const }];
    expect(fitHint(unrated, false)).toBe("add-grades");
    expect(fitHint(unrated, true)).toBe("no-entry-details");
    expect(fitHint([{ fit: "unknown" }, { fit: "safe" }], true)).toBeNull();
    expect(fitHint([], false)).toBeNull();
  });

  it("treats a result as having no fit when grades couldn't be compared", () => {
    expect(gradeCompared({ fit: "unknown" })).toBe(false);
    expect(gradeCompared({ fit: "target" })).toBe(true);
  });
});

describe("FinderSearch at catalogue scale", () => {
  it("heads results with the total across every page", () => {
    expect(resultsHeading({ total: 0, page: 1, pageSize: 50 }, 0)).toBe("No courses matched");
    expect(resultsHeading({ total: 1, page: 1, pageSize: 50 }, 1)).toBe("1 course found");
    expect(resultsHeading({ total: 37, page: 1, pageSize: 50 }, 37)).toBe("37 courses found");
    expect(resultsHeading({ total: 25_842, page: 1, pageSize: 50 }, 50)).toBe("Showing 1–50 of 25,842 courses");
    expect(resultsHeading({ total: 25_842, page: 517, pageSize: 50 }, 42)).toBe("Showing 25,801–25,842 of 25,842 courses");
  });

  it("credits HESA (CC BY 4.0) under the results with the exact wording and a licence link", () => {
    const html = renderToStaticMarkup(<FinderDataCredit />);
    expect(HESA_CREDIT).toBe("Course information contains data from HESA (Discover Uni), licensed under CC BY 4.0. We have selected, reformatted and added to this data.");
    expect(html).toContain("Course information contains data from HESA (Discover Uni), licensed under CC BY 4.0.");
    expect(html).toContain('href="https://creativecommons.org/licenses/by/4.0/"');
  });

  it("credits CRICOS (CC BY 2.5 AU) for Australian courses under the results, with its own licence link", () => {
    const html = renderToStaticMarkup(<FinderDataCredit />);
    expect(html).toContain(
      "Australian course information contains data from CRICOS (Australian Government Department of Education), licensed under CC BY 2.5 AU. We have selected, reformatted and added to this data.",
    );
    expect(html).toContain('href="https://creativecommons.org/licenses/by/2.5/au/"');
  });
});
