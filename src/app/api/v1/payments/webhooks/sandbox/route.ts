import { sandboxWebhookDefinition } from "@/features/payments/server/webhook";
import { defineRoute } from "@/lib/access/define-route";

/** PAY-02: sandbox gateway webhook. The signature on the raw body is checked before anything else. */
export const POST = defineRoute({ ...sandboxWebhookDefinition, source: "raw" });
