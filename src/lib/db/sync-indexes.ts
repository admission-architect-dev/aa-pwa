import "server-only";

import mongoose from "mongoose";
import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { AppError, type ErrorDetail } from "@/lib/errors/app-error";

import "./all-models";

const noInput = z.object({});

/** A MongoDB error name only: its message can quote the duplicate value, such as an email. */
function safeReason(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    if ("codeName" in error && typeof error.codeName === "string") return error.codeName;
    if ("code" in error && error.code === 11000) return "DuplicateKey";
  }
  return "IndexBuildFailed";
}

/**
 * R8: production doesn't build indexes on its own, so each deploy calls this.
 * It only adds indexes and never drops one, unlike Mongoose's `syncIndexes`, so
 * it's safe to repeat. One failure doesn't stop the rest, and the job still
 * fails so the deploy can stop.
 */
export const syncIndexesJobDefinition = {
  name: "jobs.sync-indexes",
  access: { kind: "job" },
  input: noInput,
  handler: async () => {
    const names = mongoose.modelNames();
    const failures: ErrorDetail[] = [];
    for (const name of names) {
      try {
        await mongoose.model(name).createIndexes();
      } catch (error) {
        const reason = safeReason(error);
        console.error(JSON.stringify({ level: "error", event: "db.index_sync_failed", model: name, reason }));
        failures.push({ field: name, code: reason, message: "This collection's indexes could not be built." });
      }
    }
    if (failures.length > 0) throw new AppError("DEPENDENCY_UNAVAILABLE", "Some database indexes could not be built.", failures);
    return { models: names.length, failed: 0 };
  },
} satisfies GuardDefinition<typeof noInput, { models: number; failed: number }>;
