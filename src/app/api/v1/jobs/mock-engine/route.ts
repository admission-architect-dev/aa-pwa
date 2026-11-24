import { mockEngineJobDefinition } from "@/features/mock-engine/server/engine-jobs";
import { defineRoute } from "@/lib/access/define-route";

/** MOCK-03/07: close timed-out sections and grade essays. Every 2 minutes with the job secret. */
export const POST = defineRoute({ ...mockEngineJobDefinition, source: "none" });
