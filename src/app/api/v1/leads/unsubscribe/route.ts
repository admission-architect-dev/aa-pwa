import { unsubscribeLeadDefinition } from "@/features/leads/server/lead-consent";
import { defineRoute } from "@/lib/access/define-route";

/** LEAD-04: one-click unsubscribe from mail clients (`List-Unsubscribe-Post`). The token is in the query. */
export const POST = defineRoute({ ...unsubscribeLeadDefinition, source: "query" });
