import { ASSISTANT_DEVICE_COOKIE, ASSISTANT_DEVICE_DAYS } from "@/features/knowledge-base/constants/assistant.constants";
import { GUEST_ATTEMPT_DAYS, SAMPLE_COOKIE } from "@/features/mock-tests/constants/mock.constants";

/**
 * Every cookie and browser-storage key the site sets, for the Privacy Policy's
 * cookie table (SRD 5.4). All are essential, so no consent banner is needed;
 * adding analytics or advertising would need one. cookie-list.test.ts checks this
 * stays in step with the code.
 */
export const COOKIE_LIST = [
  { name: "aa.session_token", purpose: "Keeps you signed in.", lasts: "Up to 30 days, renewed while you use the site" },
  { name: "aa.state, aa.oauth_state", purpose: "Checks that a Google sign-in was started on this device.", lasts: "Up to 10 minutes" },
  { name: SAMPLE_COOKIE, purpose: "Lets you return to your free IELTS test without an account.", lasts: `${GUEST_ATTEMPT_DAYS} days` },
  { name: ASSISTANT_DEVICE_COOKIE, purpose: "Applies the AI assistant's fair-use limits to this device.", lasts: `${ASSISTANT_DEVICE_DAYS} days` },
  { name: "aa.session-refreshed-at (local storage)", purpose: "Remembers when your sign-in was last renewed.", lasts: "Until you clear your browser data" },
] as const;
