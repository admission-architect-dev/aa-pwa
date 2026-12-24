import { describe, expect, it } from "vitest";

import { mediaResponse } from "./byte-range";

const file = { bytes: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), contentType: "audio/mpeg" };
const get = async (range: string | null) => {
  const response = mediaResponse(file, {}, range);
  return { status: response.status, range: response.headers.get("Content-Range"), length: response.headers.get("Content-Length"), bytes: [...new Uint8Array(await response.arrayBuffer())] };
};

describe("audio with byte ranges (needed by Safari)", () => {
  it("answers the first small range an iPhone asks for", async () => {
    expect(await get("bytes=0-1")).toEqual({ status: 206, range: "bytes 0-1/10", length: "2", bytes: [0, 1] });
  });
  it("answers open, end and too-long ranges", async () => {
    expect(await get("bytes=7-")).toMatchObject({ status: 206, range: "bytes 7-9/10", bytes: [7, 8, 9] });
    expect(await get("bytes=-3")).toMatchObject({ status: 206, range: "bytes 7-9/10", bytes: [7, 8, 9] });
    expect(await get("bytes=8-500")).toMatchObject({ status: 206, range: "bytes 8-9/10", bytes: [8, 9] });
  });
  it("sends the whole file without a range it understands, and refuses one past the end", async () => {
    expect(await get(null)).toMatchObject({ status: 200, range: null, length: "10" });
    expect(await get("bytes=0-1,4-5")).toMatchObject({ status: 200, length: "10" });
    expect(await get("bytes=10-")).toMatchObject({ status: 416, range: "bytes */10", bytes: [] });
  });
});
