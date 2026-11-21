import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { syncIndexesJobDefinition } from "@/lib/db/sync-indexes";
import type { ServerDeps } from "@/lib/server-deps";

import { call, leadDeps } from "../helpers/lead-harness";
import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));
vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined, updateTag: () => undefined }));

const JOB = { authorization: "Bearer test-job-secret-that-is-long-enough-000" };

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const indexNames = async (collection: string) => (await mongoose.connection.db!.collection(collection).indexes()).map((index) => index.name);

describe("database index sync (R8)", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  let deps: ServerDeps;

  beforeAll(async () => {
    db = await startTestDb();
    deps = leadDeps(db.uri);
    // Let every model's automatic build finish, so it can't race the drop below.
    await import("@/lib/db/all-models");
    await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
  });
  afterAll(async () => {
    await db.stop();
  });
  beforeEach(async () => {
    await mongoose.connection.db!.dropDatabase();
  });

  it("R8 every file that defines a model is in the registry", () => {
    const registry = readFileSync("src/lib/db/all-models.ts", "utf8");
    const definers = sourceFiles("src").filter((path) => {
      const text = readFileSync(path, "utf8");
      return /defineModel(?:<[^>]*>)?\(/.test(text) && !path.replace(/\\/g, "/").endsWith("src/lib/db/connect.ts");
    });
    expect(definers.length).toBeGreaterThan(10);
    for (const path of definers) {
      const modulePath = relative("src", path).replace(/\\/g, "/").replace(/\.tsx?$/, "");
      expect(registry, `${modulePath} is missing from all-models.ts`).toContain(`"@/${modulePath}"`);
    }
  });

  it("R8 needs the job secret", async () => {
    const outcome = await call(syncIndexesJobDefinition, {}, deps);
    expect(!outcome.ok && outcome.status).toBe(401);
  });

  it("R8 creates the indexes launch depends on", async () => {
    const outcome = await call(syncIndexesJobDefinition, {}, deps, { headers: JOB });
    expect(outcome.ok && outcome.data.failed).toBe(0);
    expect(outcome.ok && outcome.data.models).toBe(mongoose.modelNames().length);
    expect(await indexNames("kbChunks")).toContain("kb_text");
    expect(await indexNames("mockForms")).toContain("one_live_form");
    expect(await indexNames("leads")).toContain("currentEmail_1");
    expect(await indexNames("articles")).toContain("slug_1");
    expect(await indexNames("users")).toContain("email_1");
  });

  it("R8 is safe to repeat and never drops an index it doesn't know", async () => {
    await mongoose.connection.db!.collection("leads").createIndex({ name: 1 }, { name: "team_added_index" });
    await call(syncIndexesJobDefinition, {}, deps, { headers: JOB });
    const again = await call(syncIndexesJobDefinition, {}, deps, { headers: JOB });
    expect(again.ok && again.data.failed).toBe(0);
    expect(await indexNames("leads")).toContain("team_added_index");
  });

  it("R8 fails loudly on duplicate data, without leaking it, and still builds the rest", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const users = mongoose.connection.db!.collection("users");
    await users.insertMany([{ email: "private-person@example.com" }, { email: "private-person@example.com" }] as never[]);
    const outcome = await call(syncIndexesJobDefinition, {}, deps, { headers: JOB });
    expect(!outcome.ok && outcome.status).toBe(503);
    expect(!outcome.ok && outcome.error.details.some((detail) => detail.field === "User")).toBe(true);
    expect(JSON.stringify(outcome)).not.toContain("private-person");
    expect(JSON.stringify(error.mock.calls)).not.toContain("private-person");
    expect(await indexNames("kbChunks")).toContain("kb_text");
    error.mockRestore();
  });
});
