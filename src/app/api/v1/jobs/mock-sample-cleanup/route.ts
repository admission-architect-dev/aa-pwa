import { sampleCleanupJobDefinition } from "@/features/mock-tests/server/sample-cleanup";
import { defineRoute } from "@/lib/access/define-route";

/** Deletes unclaimed IELTS sample attempts. Called daily with `Authorization: Bearer <JOB_SECRET>`. */
export const POST = defineRoute({ ...sampleCleanupJobDefinition, source: "none" });
