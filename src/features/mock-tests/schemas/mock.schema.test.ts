import { describe, expect, it } from "vitest";

import { fakeFormFile } from "../../../../tests/fixtures/ielts-sample";
import { formFileSchema } from "./mock.schema";

describe("formFileSchema", () => {
  it("accepts a complete 13-question form", () => {
    expect(formFileSchema.safeParse(fakeFormFile()).success).toBe(true);
  });

  it("MOCK-14 rejects a form item without an origin", () => {
    const file = fakeFormFile();
    const withoutOrigin: Partial<(typeof file.items)[number]> = { ...file.items[0]! };
    delete withoutOrigin.origin;
    expect(formFileSchema.safeParse({ ...file, items: [withoutOrigin, ...file.items.slice(1)] }).success).toBe(false);
  });

  it("rejects a form that isn't exactly 13 items", () => {
    const file = fakeFormFile();
    expect(formFileSchema.safeParse({ ...file, items: file.items.slice(1) }).success).toBe(false);
  });

  it("rejects a choice answer that isn't one of the options", () => {
    const file = fakeFormFile();
    const items = file.items.map((item) => (item.type === "single_choice" ? { ...item, accepted: ["Z"] } : item));
    expect(formFileSchema.safeParse({ ...file, items }).success).toBe(false);
  });

  it("rejects repeated question keys", () => {
    const file = fakeFormFile();
    const items = file.items.map((item) => ({ ...item, itemKey: "same" }));
    expect(formFileSchema.safeParse({ ...file, items }).success).toBe(false);
  });
});
