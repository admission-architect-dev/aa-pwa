import { defineRoute } from "@/lib/access/define-route";
import { guardJobDefinition } from "@/lib/guard/guard-jobs";

/** GUARD-11/13: budget and spike alerts, housekeeping. Hourly with the job secret. */
export const POST = defineRoute({ ...guardJobDefinition, source: "none" });
