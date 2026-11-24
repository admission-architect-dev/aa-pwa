import { MAX_AUDIO_BYTES, uploadAudioStimulusDefinition } from "@/features/mock-engine/server/authoring";
import { defineRoute } from "@/lib/access/define-route";

/** Authors upload a listening track (body = audio bytes; exam, title, origin in the query). */
export const POST = defineRoute({ ...uploadAudioStimulusDefinition, source: "upload", maxUploadBytes: MAX_AUDIO_BYTES });
