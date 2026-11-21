/** KB-05. */
export const GUEST_MESSAGES_PER_DAY = 10;
export const STUDENT_MESSAGES_PER_DAY = 30;
export const MAX_MESSAGE_CHARS = 2000;
/** Decision 5: a ceiling against floods, high enough for a venue sharing one IP. */
export const IP_MESSAGES_PER_DAY = 500;
/** Decision 5: protects Groq's free tier. Override with AI_DAILY_MESSAGE_CAP. */
export const DEFAULT_DAILY_MESSAGE_CAP = 100;
export const MAX_EARLIER_QUESTIONS = 3;
export const MAX_EARLIER_QUESTION_CHARS = 300;
export const ASSISTANT_DEVICE_COOKIE = "aa_assistant_device";
export const ASSISTANT_DEVICE_DAYS = 30;
