import { z } from "zod";

import { MAX_EARLIER_QUESTION_CHARS, MAX_EARLIER_QUESTIONS, MAX_MESSAGE_CHARS } from "../constants/assistant.constants";

export const askAssistantSchema = z.object({
  message: z.string().trim().min(1, "Type a question").max(MAX_MESSAGE_CHARS, `Use ${MAX_MESSAGE_CHARS} characters or fewer`),
  /** The user's own earlier questions, for follow-ups. Never model answers, which a client could fake. */
  earlierQuestions: z.array(z.string().trim().min(1).max(MAX_EARLIER_QUESTION_CHARS)).max(MAX_EARLIER_QUESTIONS),
  turnstileToken: z.string().trim().min(1).max(2048).optional(),
  /** KB-06: signed-in users' turns are added to this saved conversation (a new one when absent). */
  conversationId: z.uuid().optional(),
  /** Only the signed-in assistant page saves chats; the public page promises not to. */
  save: z.boolean().default(false),
});
