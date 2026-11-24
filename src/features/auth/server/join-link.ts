import "server-only";

import { getEnv, studentSignUpOpen } from "@/config/env";
import { WAITLIST_HREF } from "@/features/auth/sign-up-status";

export type JoinLink = { href: string; label: string; signUpOpen: boolean };

/** The main "join" button for public pages: sign-up when it's open, the waitlist otherwise. */
export function getJoinLink(): JoinLink {
  return studentSignUpOpen(getEnv())
    ? { href: "/register", label: "Get started", signUpOpen: true }
    : { href: WAITLIST_HREF, label: "Join the waitlist", signUpOpen: false };
}
