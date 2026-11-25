/** SRD 4.19 (LAB) limits. */
export const MODULE_KINDS = ["lesson", "reading", "video", "quiz"] as const;
export type ModuleKind = (typeof MODULE_KINDS)[number];

export const LAB_LANGUAGES = ["python", "javascript"] as const;
export type LabLanguage = (typeof LAB_LANGUAGES)[number];

export const SESSION_STATUSES = ["scheduled", "live", "ended"] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

/** Longest shared code (characters). Each edit sends the whole text. */
export const MAX_CODE_LENGTH = 20_000;
export const MAX_OUTPUT_LENGTH = 3_000;
export const MAX_CHAT_LENGTH = 1_000;
/** LAB-02: room tokens last one hour. */
export const ROOM_TOKEN_TTL_MS = 60 * 60 * 1000;
/** LAB-06: a heartbeat counts the minute it falls in; browsers send one every 30 s. */
export const HEARTBEAT_SECONDS = 30;
/** LAB-05: Python runs are stopped after this long in the browser. */
export const RUN_TIMEOUT_MS = 10_000;
/** Authorship timeline entries kept per session (LAB-07). */
export const MAX_TIMELINE = 2_000;
