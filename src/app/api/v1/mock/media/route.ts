import { mediaDefinition } from "@/features/mock-engine/server/attempts";
import { defineRoute } from "@/lib/access/define-route";
import { mediaResponse } from "@/lib/http/byte-range";

/** SRD 4.8 step 3: listening audio for the caller's open attempt (each recording plays once in a full test). */
export const GET = defineRoute({ ...mediaDefinition, source: "query", toResponse: (file, headers, request) => mediaResponse(file, headers, request.headers.get("range")) });
