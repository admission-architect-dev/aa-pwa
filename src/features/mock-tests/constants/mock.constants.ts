/** SRD 4.8. The Phase 0 sample uses three of the item types; Phase 1 adds the rest. */
export const MOCK_ITEM_TYPES = ["true_false_not_given", "single_choice", "gap_fill"] as const;
export type MockItemType = (typeof MOCK_ITEM_TYPES)[number];

/** MOCK-14: where every question came from. */
export const MOCK_ITEM_ORIGINS = ["in_house", "licensed", "ai_reviewed"] as const;
export type MockItemOrigin = (typeof MOCK_ITEM_ORIGINS)[number];

export const MOCK_FORM_STATUSES = ["draft", "live", "retired"] as const;
export type MockFormStatus = (typeof MOCK_FORM_STATUSES)[number];

export const MOCK_ATTEMPT_STATUSES = ["in_progress", "submitted"] as const;
export type MockAttemptStatus = (typeof MOCK_ATTEMPT_STATUSES)[number];

export const SAMPLE_FORM_KEY = "ielts-reading-sample";
export const SAMPLE_QUESTION_COUNT = 13;
export const SAMPLE_MINUTES = 20;
/** MOCK-03: default network grace after the deadline. */
export const SAVE_GRACE_SECONDS = 5;
/** Decision 6: unclaimed guest attempts are deleted after this long. */
export const GUEST_ATTEMPT_DAYS = 30;
/** Decision 6, raised from 5 because event Wi-Fi puts many students on one IP (R63). */
export const SAMPLE_START_LIMIT_PER_HOUR = 60;
/** Per attempt, so one phone can never use up a room's allowance on shared Wi-Fi. */
export const SAMPLE_SAVES_PER_ATTEMPT_HOUR = 300;
export const SAMPLE_SUBMITS_PER_ATTEMPT_HOUR = 30;
/** Only a ceiling against floods: a full venue shares one IP. */
export const SAMPLE_SAVE_IP_CEILING_PER_HOUR = 20_000;
export const SAMPLE_ACTION_IP_CEILING_PER_HOUR = 2_000;
export const MAX_ANSWER_LENGTH = 100;
export const SAMPLE_COOKIE = "aa_ielts_sample";
