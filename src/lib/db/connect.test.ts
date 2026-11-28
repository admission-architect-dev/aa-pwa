import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CONNECT_OPTIONS, connectDb, disconnectDb } from "./connect";

// R99: on a Netlify cold start the first connection attempt can time out while
// the server is still loading its code; a page then showed "Something went
// wrong" until the visitor refreshed.
describe("connectDb on a cold start (R99)", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await disconnectDb();
  });

  it("retries once when the first attempt fails, so the page still loads", async () => {
    const connect = vi
      .spyOn(mongoose, "connect")
      .mockRejectedValueOnce(new Error("Socket 'secureConnect' timed out after 8747ms"))
      .mockResolvedValueOnce(mongoose);

    await expect(connectDb("mongodb://cold-start.test/aa", { autoIndex: false })).resolves.toBe(mongoose);
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it("gives up after the retry and forgets the failure, so the next request tries again", async () => {
    const connect = vi.spyOn(mongoose, "connect").mockRejectedValue(new Error("Could not connect to any servers"));

    await expect(connectDb("mongodb://down.test/aa", { autoIndex: false })).rejects.toThrow(/Could not connect/);
    expect(connect).toHaveBeenCalledTimes(2);

    connect.mockResolvedValueOnce(mongoose);
    await expect(connectDb("mongodb://down.test/aa", { autoIndex: false })).resolves.toBe(mongoose);
  });

  it("allows a slow cold-start handshake more than 5 seconds", () => {
    expect(CONNECT_OPTIONS.serverSelectionTimeoutMS).toBeGreaterThanOrEqual(8_000);
    expect(CONNECT_OPTIONS.connectTimeoutMS).toBeGreaterThanOrEqual(8_000);
  });
});
