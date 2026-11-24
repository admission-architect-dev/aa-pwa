import { MAX_ANSWER_BYTES, uploadAnswerDefinition } from "@/features/speaking-ai/server/speaking";
import { defineRoute } from "@/lib/access/define-route";

/** SPEAK-01: one recording (body) for one question (?attemptId=…&item=…). */
export const POST = defineRoute({ ...uploadAnswerDefinition, source: "upload", maxUploadBytes: MAX_ANSWER_BYTES });
