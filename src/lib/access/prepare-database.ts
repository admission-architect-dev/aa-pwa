import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { ensureDb, type ServerDeps } from "@/lib/server-deps";

/** Connects to MongoDB, turning a failure into a safe 503 (details go to the server log only). */
export async function prepareDatabase(deps: ServerDeps): Promise<void> {
  try {
    await ensureDb(deps);
  } catch (error) {
    console.error(
      JSON.stringify({ level: "error", event: "db.connect_failed", error: error instanceof Error ? error.message : String(error) }),
    );
    throw new AppError("DEPENDENCY_UNAVAILABLE", "The service is temporarily unavailable. Please try again.");
  }
}
