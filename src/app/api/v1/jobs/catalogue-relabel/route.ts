import { catalogueRelabelJobDefinition } from "@/features/university-finder/server/catalogue-relabel";
import { defineRoute } from "@/lib/access/define-route";

/** QA 17 Dec, one-time: count (default) or, with ?apply=yes, relabel integrated master's courses. Job secret only. */
export const POST = defineRoute({ ...catalogueRelabelJobDefinition, source: "query" });
