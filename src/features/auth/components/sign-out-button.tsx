"use client";

import { useTransition } from "react";

import clsx from "clsx";

import { Button } from "@/components/ui/button";
import { signOut } from "@/features/auth/server/actions";

/**
 * After sign-out: a full page load to the log-in page, not client navigation, so no signed-in
 * page stays in the router cache or the back/forward history. `replace` drops the current
 * entry, so Back doesn't return to it.
 */
export function leaveAfterSignOut(location: Pick<Location, "replace"> = window.location): void {
  location.replace("/login");
}

/** Signs this device out (AUTH-06), then does a full page load of the log-in page. */
export async function signOutAndLeave(location?: Pick<Location, "replace">): Promise<void> {
  await signOut({});
  leaveAfterSignOut(location);
}

/** Ends this device's session (AUTH-06) and goes to the log-in page. `tone="dark"` reads on the navy sidebar. */
export function SignOutButton({ tone = "light", className }: { tone?: "light" | "dark"; className?: string } = {}) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant={tone === "dark" ? "outline-inverse" : "ghost"}
      className={clsx(tone === "dark" && "w-full justify-start", className)}
      data-leave-guard
      disabled={pending}
      onClick={() => startTransition(() => signOutAndLeave())}
    >
      {pending ? "Signing out…" : "Sign out"}
    </Button>
  );
}
