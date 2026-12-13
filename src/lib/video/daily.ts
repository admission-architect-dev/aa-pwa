import "server-only";

import type { AppEnvConfig } from "@/config/env";

/**
 * Daily video calls (BOOK-05), server-only. The only place that holds DAILY_API_KEY:
 * it goes in the Authorization header and nowhere else (never logged, never in an
 * error message, never sent to a browser). Browsers get a short-lived meeting token.
 */

const API = "https://api.daily.co/v1";
const TIMEOUT_MS = 8_000;
/** Capped retries (SRD 2.4 rule 9): one more try after a network error, 429 or 5xx. */
const MAX_ATTEMPTS = 2;

export type DailyRoomProperties = {
  /** Unix seconds. Nobody can join after this. */
  exp: number;
  eject_at_room_exp: boolean;
  enable_prejoin_ui: boolean;
  enable_knocking: boolean;
  enable_screenshare: boolean;
  enable_chat: boolean;
  start_video_off: boolean;
  max_participants: number;
};

export type DailyTokenProperties = {
  room_name: string;
  user_name: string;
  is_owner: boolean;
  /** Unix seconds. */
  exp: number;
  eject_at_token_exp: boolean;
};

export type DailyClient = {
  /** Creates the private room, or brings an existing one's properties up to date. */
  upsertRoom(name: string, properties: DailyRoomProperties): Promise<void>;
  /** Deletes the room; a room that is already gone counts as deleted. */
  deleteRoom(name: string): Promise<void>;
  createMeetingToken(properties: DailyTokenProperties): Promise<string>;
};

/** A failed Daily call. Carries the status and Daily's error code only, never the request. */
export class DailyError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`Daily API error ${status}${code ? ` (${code})` : ""}`);
    this.name = "DailyError";
  }
}

type Fetch = typeof fetch;
type Result = { status: number; json: Record<string, unknown> };

export function createDailyClient(apiKey: string, fetchImpl: Fetch = fetch): DailyClient {
  async function call(method: "POST" | "DELETE", path: string, body?: unknown): Promise<Result> {
    let lastError = new DailyError(0, "network");
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      try {
        const response = await fetchImpl(`${API}${path}`, {
          method,
          headers: { Authorization: `Bearer ${apiKey}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
          cache: "no-store",
        });
        const json = ((await response.json().catch(() => null)) ?? {}) as Record<string, unknown>;
        if (response.status === 429 || response.status >= 500) {
          lastError = new DailyError(response.status, typeof json.error === "string" ? json.error : "");
          continue;
        }
        return { status: response.status, json };
      } catch {
        lastError = new DailyError(0, "network");
      }
    }
    throw lastError;
  }

  function fail(result: Result): never {
    throw new DailyError(result.status, typeof result.json.error === "string" ? result.json.error : "");
  }

  return {
    async upsertRoom(name, properties) {
      const path = `/rooms/${encodeURIComponent(name)}`;
      const updated = await call("POST", path, { privacy: "private", properties });
      if (updated.status === 200) return;
      if (updated.status !== 404) fail(updated);
      const created = await call("POST", "/rooms", { name, privacy: "private", properties });
      if (created.status === 200) return;
      // Someone else created it a moment ago: update that one instead.
      if (created.status === 400 && /already exists/i.test(String(created.json.info ?? ""))) {
        const again = await call("POST", path, { privacy: "private", properties });
        if (again.status === 200) return;
        fail(again);
      }
      fail(created);
    },
    async deleteRoom(name) {
      const result = await call("DELETE", `/rooms/${encodeURIComponent(name)}`);
      if (result.status === 200 || result.status === 404) return;
      fail(result);
    },
    async createMeetingToken(properties) {
      const result = await call("POST", "/meeting-tokens", { properties });
      if (result.status !== 200 || typeof result.json.token !== "string") fail(result);
      return result.json.token;
    },
  };
}

/** The Daily client for these deps: tests pass their own; null when no key is set (local only). */
export function dailyFor(deps: { env: Pick<AppEnvConfig, "dailyApiKey">; daily?: DailyClient }): DailyClient | null {
  if (deps.daily) return deps.daily;
  return deps.env.dailyApiKey ? createDailyClient(deps.env.dailyApiKey) : null;
}

/** The room's address on our Daily domain. */
export function dailyRoomUrl(domain: string, roomName: string): string {
  return `https://${domain}/${encodeURIComponent(roomName)}`;
}
