"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import clsx from "clsx";

import { Button } from "@/components/ui/button";
import { signOut } from "@/features/auth/server/actions";

/** Ends this device's session (AUTH-06) and goes to the log-in page. `tone="dark"` reads on the navy sidebar. */
export function SignOutButton({ tone = "light", className }: { tone?: "light" | "dark"; className?: string } = {}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant={tone === "dark" ? "outline-inverse" : "ghost"}
      className={clsx(tone === "dark" && "w-full justify-start", className)}
      data-leave-guard
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await signOut({});
          router.replace("/login");
          router.refresh();
        })
      }
    >
      {pending ? "Signing out…" : "Sign out"}
    </Button>
  );
}
