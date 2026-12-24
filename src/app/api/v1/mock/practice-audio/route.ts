import { MAX_MP3_BYTES } from "@/features/mock-engine/practice-test-limits";
import { previewPracticeAudioDefinition, uploadPracticeAudioDefinition } from "@/features/mock-engine/server/practice-tests";
import { defineRoute } from "@/lib/access/define-route";
import { mediaResponse } from "@/lib/http/byte-range";

/** Admins add one Listening recording to an uploaded practice test (body = the MP3; formId and file name in the query). */
export const POST = defineRoute({ ...uploadPracticeAudioDefinition, source: "upload", maxUploadBytes: MAX_MP3_BYTES });

/** Admins listen to a recording in the preview. */
export const GET = defineRoute({ ...previewPracticeAudioDefinition, source: "query", toResponse: (file, headers, request) => mediaResponse(file, headers, request.headers.get("range")) });
