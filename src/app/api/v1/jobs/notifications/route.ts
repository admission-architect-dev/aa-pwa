import { notificationJobDefinition } from "@/features/notifications/server/notify";
import { defineRoute } from "@/lib/access/define-route";

/** NOTIF-03: called every 5 minutes by the scheduler with `Authorization: Bearer <JOB_SECRET>`. */
export const POST = defineRoute({ ...notificationJobDefinition, source: "none" });
