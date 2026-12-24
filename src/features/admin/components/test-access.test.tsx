import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../server/actions", () => ({ giveTestAccess: vi.fn(), removeTestAccess: vi.fn(), allowExtraAttempt: vi.fn() }));

import { TestAccess } from "./test-access";

describe("Practice test access on a student's page", () => {
  it("shows what's open now with its end date, and offers another attempt only for a finished test", () => {
    const html = renderToStaticMarkup(
      <TestAccess
        userId="u1"
        name="Made-up Student"
        data={{
          today: "2026-12-24",
          access: [{ exam: "SAT", lastDay: "2027-01-10", removable: true }, { exam: null, lastDay: null, removable: false }],
          tests: [
            { formKey: "a", title: "Made-up test A", attempts: 1, state: "finished" },
            { formKey: "b", title: "Made-up test B", attempts: 2, state: "in_progress" },
          ],
        }}
      />,
    );
    expect(html).toContain("until 10 Jan 2027");
    expect(html).toContain("All exams (older premium)");
    expect(html.match(/>Remove</g)).toHaveLength(1);
    expect(html.match(/Allow one more attempt/g)).toHaveLength(1);
    expect(html).toContain('min="2026-12-24"');
  });

  it("says so when there is no access and no test", () => {
    const html = renderToStaticMarkup(<TestAccess userId="u1" name="Made-up Student" data={{ today: "2026-12-24", access: [], tests: [] }} />);
    expect(html).toContain("No access now.");
    expect(html).toContain("None yet.");
  });
});
