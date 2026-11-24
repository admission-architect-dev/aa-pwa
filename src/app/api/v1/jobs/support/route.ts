import { supportJobDefinition } from "@/features/support/server/support";
import { defineRoute } from "@/lib/access/define-route";

/** KB-06/07: support SLA alerts and assistant chat retention. Hourly with the job secret. */
export const POST = defineRoute({ ...supportJobDefinition, source: "none" });
