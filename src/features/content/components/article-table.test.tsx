import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { StudioArticleRow } from "../server/article-admin";

const fixtures = vi.hoisted(() => ({ rows: [] as StudioArticleRow[] }));
vi.mock("./require-editor", () => ({ requireContentEditor: async () => ({ id: "e1" }) }));
vi.mock("@/lib/server-deps", () => ({ getServerDeps: () => ({ clock: { now: () => new Date("2026-12-08T10:00:00Z") } }) }));
vi.mock("../server/article-admin", () => ({ listStudioArticles: async () => fixtures.rows }));

import { ArticleTable } from "./article-table";

const row = (id: string, over: Partial<StudioArticleRow>): StudioArticleRow => ({
  id,
  type: "guide",
  slug: id,
  title: `Guide ${id}`,
  isLive: true,
  hasUnpublishedChanges: false,
  assistant: "used",
  updatedAt: "2026-12-01T10:00:00Z",
  ...over,
});

describe("Studio article list: assistant status (QA #33)", () => {
  it("counts live articles the assistant uses and labels each reason; drafts get no label", async () => {
    fixtures.rows = [
      row("a", {}),
      row("b", { assistant: "not_ticked" }),
      row("c", { assistant: "review_passed" }),
      row("d", { isLive: false, assistant: null }),
    ];
    const html = renderToStaticMarkup(await ArticleTable());
    expect(html).toContain("1 of 3 live articles are used by the AI assistant.");
    expect(html).toContain(">Used by assistant<");
    expect(html).toContain("Not used by assistant: not ticked");
    expect(html).toContain("Not used by assistant: review date passed");
    const draft = html.slice(html.indexOf("Guide d"));
    expect(draft).not.toContain("assistant");
  });
});
