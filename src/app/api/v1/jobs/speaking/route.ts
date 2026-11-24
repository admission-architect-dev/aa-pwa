import { speakingJobDefinition } from "@/features/speaking-ai/server/speaking";
import { defineRoute } from "@/lib/access/define-route";

/** SPEAK-02/05: process recordings and delete old audio. Every 2 minutes with the job secret. */
export const POST = defineRoute({ ...speakingJobDefinition, source: "none" });
