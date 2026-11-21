import "server-only";

import type { GuardDefinition } from "@/lib/access/guard";
import { op } from "@/lib/db/connect";

import { emptySchema } from "../schemas/mock.schema";
import { MockAttemptModel } from "./mock.model";

/** Decision 6: removes guest attempts nobody claimed within 30 days. Safe to repeat. */
export const sampleCleanupJobDefinition = {
  name: "jobs.mock-sample-cleanup",
  access: { kind: "job" },
  input: emptySchema,
  handler: async (_input, ctx) => {
    const result = await MockAttemptModel.deleteMany({ userId: null, deleteAfter: op({ $lte: ctx.deps.clock.now() }) });
    return { deleted: result.deletedCount };
  },
} satisfies GuardDefinition<typeof emptySchema, { deleted: number }>;
