import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { getSetting } from "@/features/settings/server/settings";
import { getCurrentUser } from "@/lib/auth/current-user";

import { ArchieButton } from "./archie-button";

/** Which chat the panel opens: signed out → public; students and parents → their saved chat. */
export function archieChatFor(role: string | null): { signedIn: boolean; saveHistory: boolean } {
  if (!role) return { signedIn: false, saveHistory: false };
  return { signedIn: true, saveHistory: role === "student" || role === "parent" };
}

async function Launcher({ placement }: { placement: "public" | "portal" }) {
  let role: string | null = null;
  let retentionMonths = 12;
  try {
    role = (await getCurrentUser())?.role ?? null;
    if (archieChatFor(role).saveHistory) retentionMonths = await getSetting("privacy.userChatMonths");
  } catch (error) {
    // The button still works, with the public chat, if these can't be read.
    unstable_rethrow(error);
  }
  return <ArchieButton placement={placement} {...archieChatFor(role)} retentionMonths={retentionMonths} />;
}

/**
 * "Ask Archie" for public pages and the student and parent portal. Only those layouts render
 * it, so it never appears in admin, mentor, partner or studio pages. It waits for the session
 * check (no flash of the wrong chat) and hides itself on the assistant pages.
 */
export function ArchieLauncher({ placement }: { placement: "public" | "portal" }) {
  return (
    <Suspense fallback={null}>
      <Launcher placement={placement} />
    </Suspense>
  );
}
