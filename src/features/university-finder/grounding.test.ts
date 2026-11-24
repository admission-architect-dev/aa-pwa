import { describe, expect, it } from "vitest";

import { isGrounded, namesIn } from "./grounding";

const allowed = ["University of Leeds", "King's College London", "Coventry University"];

describe("UNI-05 grounding check", () => {
  it("finds institution names written in text", () => {
    const found = namesIn("Try Harvard University or the University of Leeds.");
    expect(found).toHaveLength(2);
    expect(found[0]).toMatch(/Harvard University$/);
    expect(found[1]).toBe("University of Leeds");
  });

  it("accepts a summary that only names returned universities", () => {
    expect(isGrounded("The University of Leeds is a Target, and King's College London is a Reach.", ["University of Leeds"], allowed)).toBe(true);
    expect(isGrounded("Coventry is the cheapest option.", [], allowed)).toBe(true);
  });

  it("rejects a university named in the text or declared but not returned", () => {
    expect(isGrounded("You should also consider Harvard University.", [], allowed)).toBe(false);
    expect(isGrounded("A good list.", ["Stanford"], allowed)).toBe(false);
    expect(isGrounded("Look at the University of Toronto too.", [], allowed)).toBe(false);
  });
});
