import { describe, expect, it } from "vitest";

import { getObject, presignUpload, presignUrl } from "./r2";

describe("R2 request signing (SigV4, QA #29)", () => {
  it("matches Amazon's published presigned-URL example", () => {
    // https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html
    const url = presignUrl({
      method: "GET",
      host: "examplebucket.s3.amazonaws.com",
      path: "/test.txt",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      region: "us-east-1",
      now: new Date("2013-05-24T00:00:00Z"),
      expiresSeconds: 86_400,
    });
    expect(url).toContain("X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request");
    expect(url.endsWith("X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404")).toBe(true);
  });

  const config = { accountId: "acct", accessKeyId: "AKID", secretAccessKey: "secret", bucket: "aa-files" };

  it("binds an upload link to one key, one exact size and a short expiry", () => {
    const url = new URL(presignUpload(config, "incoming/abc", 7_340_032, 600, new Date("2026-12-06T10:00:00Z")));
    expect(url.host).toBe("acct.r2.cloudflarestorage.com");
    expect(url.pathname).toBe("/aa-files/incoming/abc");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;host");
    // A different size is a different signature, so R2 refuses any other body.
    const other = new URL(presignUpload(config, "incoming/abc", 7_340_033, 600, new Date("2026-12-06T10:00:00Z")));
    expect(other.searchParams.get("X-Amz-Signature")).not.toBe(url.searchParams.get("X-Amz-Signature"));
  });

  it("refuses keys we didn't generate", () => {
    expect(() => presignUpload(config, "../other-bucket/x", 1)).toThrow(/Invalid storage key/);
    expect(() => presignUpload(config, "a?b", 1)).toThrow(/Invalid storage key/);
  });

  it("treats a missing object as null and other failures as errors", async () => {
    expect(await getObject(config, "files/x", async () => new Response(null, { status: 404 }))).toBeNull();
    await expect(getObject(config, "files/x", async () => new Response(null, { status: 403 }))).rejects.toThrow(/403/);
    expect(Array.from((await getObject(config, "files/x", async () => new Response(new Uint8Array([1, 2, 3])))) ?? [])).toEqual([1, 2, 3]);
  });
});
