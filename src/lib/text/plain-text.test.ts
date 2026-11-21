import { describe, expect, it } from "vitest";

import { toPlainText } from "./plain-text";

describe("toPlainText (LEAD-01: HTML stripped)", () => {
  it("removes tags and script blocks, including nested tricks", () => {
    expect(toPlainText("Hello <b>team</b><script>alert(1)</script>")).toBe("Hello team");
    expect(toPlainText("<scr<b>ipt>alert(1)</scr</b>ipt>ok")).not.toMatch(/<\/?script/i);
  });

  it("keeps ordinary text that uses a less-than sign", () => {
    expect(toPlainText("My IELTS is <7 and I want UK")).toBe("My IELTS is <7 and I want UK");
    expect(toPlainText("x<y and I want UK")).toBe("x<y and I want UK");
  });
});
