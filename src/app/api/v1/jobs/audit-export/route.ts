import { auditExportJobDefinition } from "@/features/admin/server/reports";
import { defineRoute } from "@/lib/access/define-route";

/** AUD-02: daily, with the job secret. */
export const POST = defineRoute({ ...auditExportJobDefinition, source: "none" });
