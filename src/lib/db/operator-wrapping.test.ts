import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * sanitizeFilter (connect.ts) turns any unwrapped `{ $op: ... }` in a mongoose
 * filter into an equality match, which either throws a CastError or silently
 * matches nothing. Admin > Client forms crashed on one in production
 * (2026-12-02). Our own operators must be wrapped in `op()`.
 *
 * Raw driver calls (mongoose.connection.collection(...)) and index options
 * aren't sanitised, so they are listed here by file and line text.
 */
const ALLOWED = [
  { file: "features/auth/server/session-flows.ts", text: "expiresAt: { $gt: now }" },
  { file: "features/dashboards/server/dashboards.ts", text: 'collection<{ userId: string; updatedAt: Date }>("sessions")' },
  { file: "features/notifications/server/push.ts", text: "partialFilterExpression" },
  // searchPipeline builds its $match stage object line by line (aggregation pipelines aren't sanitised).
  { file: "features/university-finder/server/universities.ts", text: '{ "english.ielts": { $lte: criteria.ielts } }' },
  { file: "lib/auth/revoked-sessions.ts", text: "await sessions().deleteMany" },
];
const UNWRAPPED = /:\s*\{\s*\$(ne|in|nin|gt|gte|lt|lte|exists|regex|elemMatch|all|size|not)\b/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("query operators are wrapped in op() (sanitizeFilter, S10)", () => {
  it("has no unwrapped $-operators in mongoose filters", () => {
    const offenders: string[] = [];
    for (const path of sourceFiles("src")) {
      const relative = path.replace(/\\/g, "/").replace(/^src\//, "");
      readFileSync(path, "utf8")
        .split("\n")
        .forEach((line, index) => {
          // Aggregation pipelines aren't sanitised, so $match stages may use operators directly.
          if (!UNWRAPPED.test(line) || line.includes("op(") || line.includes("$match")) return;
          if (ALLOWED.some((allowed) => relative === allowed.file && line.includes(allowed.text))) return;
          offenders.push(`${relative}:${index + 1}: ${line.trim()}`);
        });
    }
    expect(offenders).toEqual([]);
  });
});
