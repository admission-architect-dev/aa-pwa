import { verifyCertificateDefinition } from "@/features/internships/server/certificates";
import { defineRoute } from "@/lib/access/define-route";

/** VINT-07: public certificate check (minimum fields, rate limited). */
export const GET = defineRoute({ ...verifyCertificateDefinition, source: "query" });
