import "server-only";

import { after } from "next/server";

/**
 * Runs work after the response is sent (e.g. emails), so response time is the
 * same whichever branch ran (AUTH-07 ±100 ms). Failures are logged, never shown.
 * TODO(NOTIF): move to a durable queue with retries (risk B3).
 */
export function deferAfterResponse(task: () => Promise<void>): void {
  after(async () => {
    try {
      await task();
    } catch (error) {
      console.error(
        JSON.stringify({
          level: "error",
          event: "deferred_task_failed",
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  });
}
