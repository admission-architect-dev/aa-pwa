import { describe, expect, it } from "vitest";

import { prefetchFor } from "./prefetch";

describe("prefetchFor", () => {
  it("turns prefetch off for links into signed-in areas, with or without a query", () => {
    for (const href of ["/university-finder", "/university-finder?country=FR", "/mentorship", "/services#book", "/dashboard"]) expect(prefetchFor(href)).toBe(false);
  });

  it("keeps the default for public pages", () => {
    for (const href of ["/", "/cost-calculator", "/ielts-sample", "/assistant", "/study-in/uk", "/study-abroad-services", "/contact?utm_source=services"])
      expect(prefetchFor(href)).toBeUndefined();
  });
});
