import { tickJobDefinition } from "@/features/scheduler/server/tick";
import { defineRoute } from "@/lib/access/define-route";

/** R144: runs every due timed job in one call. Every 15 minutes with the job secret. */
export const POST = defineRoute({ ...tickJobDefinition, source: "none" });
