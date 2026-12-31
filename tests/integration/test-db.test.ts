import mongoose from "mongoose";
import { afterAll, beforeAll, expect, it } from "vitest";

import { startTestDb } from "../helpers/test-db";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = (await startTestDb()).stop;
});
afterAll(async () => stop());

it("the test database never deletes expired records by itself, whatever today's date is", async () => {
  const settings = await mongoose.connection.db!.admin().command({ getParameter: 1, ttlMonitorEnabled: 1 });
  expect(settings.ttlMonitorEnabled).toBe(false);
});
