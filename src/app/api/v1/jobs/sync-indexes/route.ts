import { defineRoute } from "@/lib/access/define-route";
import { syncIndexesJobDefinition } from "@/lib/db/sync-indexes";

/** R8: called once after every deploy with `Authorization: Bearer <JOB_SECRET>`. Safe to repeat. */
export const POST = defineRoute({ ...syncIndexesJobDefinition, source: "none" });
