import { privacyJobDefinition } from "@/features/profiles/server/privacy";
import { defineRoute } from "@/lib/access/define-route";

/** PROF-05 and AUTH-10: called hourly by the scheduler with `Authorization: Bearer <JOB_SECRET>`. */
export const POST = defineRoute({ ...privacyJobDefinition, source: "none" });
