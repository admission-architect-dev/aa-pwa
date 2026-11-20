import { type ReactNode, Suspense } from "react";

import { AppShell } from "@/components/layout/app-shell";
import type { NavItem } from "@/constants/navigation";
import type { Role } from "@/lib/permissions/roles";

import { SessionGate } from "./session-gate";
import { SessionRefresher } from "./session-refresher";
import { SignOutButton } from "./sign-out-button";

type SignedInAreaProps = {
  areaLabel: string;
  navItems: readonly NavItem[];
  allow: ReadonlySet<Role>;
  children: ReactNode;
};

function GateFallback() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[40dvh] items-center justify-center">
      <span aria-hidden="true" className="size-8 animate-spin rounded-full border-4 border-line border-t-brand" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

/** A signed-in area: the shell renders at once; the page waits for the session check. */
export function SignedInArea({ areaLabel, navItems, allow, children }: SignedInAreaProps) {
  return (
    <AppShell areaLabel={areaLabel} navItems={navItems} actions={<SignOutButton />}>
      <Suspense fallback={<GateFallback />}>
        <SessionGate allow={allow}>
          <SessionRefresher />
          {children}
        </SessionGate>
      </Suspense>
    </AppShell>
  );
}
