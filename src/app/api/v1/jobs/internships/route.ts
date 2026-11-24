import { internshipsJobDefinition } from "@/features/internships/server/internship-jobs";
import { defineRoute } from "@/lib/access/define-route";

/** VINT: expire offers, start programmes, at-risk alerts (VINT-09), message retention. Hourly with the job secret. */
export const POST = defineRoute({ ...internshipsJobDefinition, source: "none" });
