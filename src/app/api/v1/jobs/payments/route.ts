import { paymentsJobDefinition } from "@/features/payments/server/payment-jobs";
import { defineRoute } from "@/lib/access/define-route";

/** PAY: expire unpaid orders, attach invoice PDFs, renewal reminders. Every 15 minutes with the job secret. */
export const POST = defineRoute({ ...paymentsJobDefinition, source: "none" });
