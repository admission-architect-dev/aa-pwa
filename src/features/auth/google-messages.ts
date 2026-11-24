/**
 * AUTH-04: what to show for the ?error= code Google sign-in sends people back
 * with. Only fixed text is ever shown; the code itself is never echoed.
 */
import { SIGN_UP_CLOSED_MESSAGE } from "./sign-up-status";

type ErrorParam = string | string[] | undefined;

const SIGN_IN_MESSAGES: Record<string, string> = {
  account_not_linked:
    "An account with this email already exists. Sign in with your password, then connect Google in Settings → Security. Forgot it? Reset your password first.",
  access_denied: "Google sign-in was cancelled.",
  // Waitlist-only launch: this Google email has no account and sign-up is closed.
  signup_disabled: SIGN_UP_CLOSED_MESSAGE,
  unable_to_create_user: SIGN_UP_CLOSED_MESSAGE,
  rate_limited: "Too many Google sign-ins from your network just now. Wait a few minutes and try again.",
  // The session hook refuses Google for Admin/Super Admin (they need the two-step code) and for blocked statuses.
  unable_to_create_session:
    "This account can't sign in with Google. Staff accounts sign in with email, password and a two-step code. No password yet? Use \"Forgot password\" to set one.",
};
const SIGN_IN_FALLBACK = "We couldn't sign you in with Google. Try again, or use your email and password.";

const LINK_MESSAGES: Record<string, string> = {
  email_does_not_match: "That Google account uses a different email. Choose the Google account with this account's email.",
  account_already_linked_to_different_user: "That Google account is already connected to another Admission Architect account.",
  access_denied: "Connecting Google was cancelled.",
};
const LINK_FALLBACK = "We couldn't connect Google. Try again.";

function lookup(code: ErrorParam, messages: Record<string, string>, fallback: string): string | null {
  if (typeof code !== "string" || code === "") return null;
  return Object.hasOwn(messages, code) ? (messages[code] ?? fallback) : fallback;
}

/** For /login and /register. */
export function googleSignInMessage(code: ErrorParam): string | null {
  return lookup(code, SIGN_IN_MESSAGES, SIGN_IN_FALLBACK);
}

/** For Settings → Security after trying to connect Google. */
export function googleLinkMessage(code: ErrorParam): string | null {
  return lookup(code, LINK_MESSAGES, LINK_FALLBACK);
}
