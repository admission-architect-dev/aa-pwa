import { applicationsJobDefinition } from "@/features/applications/server/applications";
import { defineRoute } from "@/lib/access/define-route";

/** APP-03: deadline reminders at 30, 14, 7 and 1 days. Hourly with the job secret. */
export const POST = defineRoute({ ...applicationsJobDefinition, source: "none" });
