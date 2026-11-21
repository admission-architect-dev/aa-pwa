import { calculateCostDefinition } from "@/features/cost/server/cost-service";
import { defineRoute } from "@/lib/access/define-route";

/** COST-02: the authoritative monthly calculation. Choices in, amounts from stored rates. */
export const POST = defineRoute({ ...calculateCostDefinition, source: "json" });
