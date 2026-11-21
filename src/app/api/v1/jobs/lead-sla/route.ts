import { leadSlaJobDefinition } from "@/features/leads/server/lead-sla";
import { defineRoute } from "@/lib/access/define-route";

/** LEAD-03: called every 15 minutes by the scheduler with `Authorization: Bearer <JOB_SECRET>`. */
export const POST = defineRoute({ ...leadSlaJobDefinition, source: "none" });
