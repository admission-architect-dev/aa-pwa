import { replayDefinition } from "@/features/mock-engine/server/attempts";
import { defineRoute } from "@/lib/access/define-route";
import { mediaResponse } from "@/lib/http/byte-range";

/** After a practice test is handed in, its owner may listen to its recordings again. */
export const GET = defineRoute({ ...replayDefinition, source: "query", toResponse: (file, headers, request) => mediaResponse(file, headers, request.headers.get("range")) });
