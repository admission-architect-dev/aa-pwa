import { describe, expect, it } from "vitest";

import { createDailyClient, DailyError, dailyFor, dailyRoomUrl, type DailyRoomProperties } from "./daily";

const KEY = "secret-daily-key-123";

type Call = { url: string; method: string; auth: string | null; body: unknown };

/** A fake Daily API: answers each request from the queue, in order, and records it. */
function fakeDaily(responses: (Response | Error)[]) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({ url: String(url), method: init?.method ?? "GET", auth: headers.get("authorization"), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const next = responses.shift();
    if (!next) throw new Error("unexpected call");
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
  return { calls, client: createDailyClient(KEY, fetchImpl) };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const PROPS: DailyRoomProperties = {
  exp: 1_765_000_000,
  eject_at_room_exp: true,
  enable_prejoin_ui: true,
  enable_knocking: false,
  enable_screenshare: true,
  enable_chat: true,
  start_video_off: false,
  max_participants: 2,
};

describe("BOOK-05 Daily client (API mocked)", () => {
  it("creates a private room when it doesn't exist yet, sending the key only as a Bearer header", async () => {
    const { calls, client } = fakeDaily([json(404, { error: "not-found" }), json(200, { name: "aa-room" })]);
    await client.upsertRoom("aa-room", PROPS);
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual(["POST https://api.daily.co/v1/rooms/aa-room", "POST https://api.daily.co/v1/rooms"]);
    expect(calls[1]?.body).toEqual({ name: "aa-room", privacy: "private", properties: PROPS });
    expect(calls.every((call) => call.auth === `Bearer ${KEY}`)).toBe(true);
    expect(JSON.stringify(calls.map((call) => [call.url, call.body]))).not.toContain(KEY);
  });

  it("updates an existing room (e.g. a new expiry after a reschedule) without creating another", async () => {
    const { calls, client } = fakeDaily([json(200, { name: "aa-room" })]);
    await client.upsertRoom("aa-room", PROPS);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.body).toEqual({ privacy: "private", properties: PROPS });
  });

  it("treats a room someone else just created as present and updates it", async () => {
    const { calls, client } = fakeDaily([json(404, {}), json(400, { error: "invalid-request-error", info: "a room named aa-room already exists" }), json(200, {})]);
    await client.upsertRoom("aa-room", PROPS);
    expect(calls).toHaveLength(3);
  });

  it("creates a meeting token with the given properties and returns it", async () => {
    const { calls, client } = fakeDaily([json(200, { token: "tok_abc" })]);
    const token = await client.createMeetingToken({ room_name: "aa-room", user_name: "Ali", is_owner: false, exp: PROPS.exp, eject_at_token_exp: true });
    expect(token).toBe("tok_abc");
    expect(calls[0]).toMatchObject({ method: "POST", url: "https://api.daily.co/v1/meeting-tokens", body: { properties: { room_name: "aa-room", user_name: "Ali", is_owner: false, exp: PROPS.exp } } });
  });

  it("deletes a room; one that is already gone counts as deleted", async () => {
    const { calls, client } = fakeDaily([json(200, { deleted: true }), json(404, { error: "not-found" })]);
    await client.deleteRoom("aa-room");
    await client.deleteRoom("aa-room");
    expect(calls.map((call) => call.method)).toEqual(["DELETE", "DELETE"]);
  });

  it("retries once (capped) on 5xx or a network error, then fails with a DailyError that never contains the key", async () => {
    const { calls, client } = fakeDaily([json(503, { error: "unavailable" }), new Error(`boom ${KEY}`)]);
    const failure = await client.createMeetingToken({ room_name: "r", user_name: "A", is_owner: false, exp: 1, eject_at_token_exp: true }).catch((error: unknown) => error);
    expect(calls).toHaveLength(2);
    expect(failure).toBeInstanceOf(DailyError);
    expect(String((failure as Error).message)).not.toContain(KEY);
  });

  it("doesn't retry a 4xx; the error carries the status and Daily's code", async () => {
    const { calls, client } = fakeDaily([json(401, { error: "authorization-header-error" })]);
    await expect(client.deleteRoom("r")).rejects.toMatchObject({ status: 401, code: "authorization-header-error" });
    expect(calls).toHaveLength(1);
  });

  it("is off without a key (local), uses a test client when given, and builds room URLs on our domain", () => {
    expect(dailyFor({ env: { dailyApiKey: null } })).toBeNull();
    expect(dailyFor({ env: { dailyApiKey: "k" } })).not.toBeNull();
    const fake = { upsertRoom: async () => {}, deleteRoom: async () => {}, createMeetingToken: async () => "t" };
    expect(dailyFor({ env: { dailyApiKey: null }, daily: fake })).toBe(fake);
    expect(dailyRoomUrl("admissionarchitect.daily.co", "aa-1-ab")).toBe("https://admissionarchitect.daily.co/aa-1-ab");
  });
});
