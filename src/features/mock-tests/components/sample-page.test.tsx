import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/server-deps", () => ({ getServerDeps: () => ({}) }));
vi.mock("@/lib/access/prepare-database", () => ({
  prepareDatabase: async () => {
    throw new Error("querySrv ECONNREFUSED");
  },
}));

import { SamplePage } from "./sample-page";

describe("free IELTS sample page", () => {
  it("still has exactly one h1 when the test can't be loaded", async () => {
    const html = renderToStaticMarkup(await SamplePage());
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain("We can&#x27;t load the test right now");
  });
});
