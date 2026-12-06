import { type ReactNode, Suspense } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { PortalSidebarSkeleton, PortalTabBarSkeleton, StudentShell } from "@/components/layout/student-shell";
import type { NavItem } from "@/constants/navigation";
import type { Role } from "@/lib/permissions/roles";

import { PortalAccount } from "./portal-account";
import { PortalSidebar, PortalTabs } from "./portal-navigation";
import { SessionGate } from "./session-gate";
import { SessionRefresher } from "./session-refresher";
import { SignOutButton } from "./sign-out-button";

type SignedInAreaProps = {
  areaLabel: string;
  navItems: readonly NavItem[];
  allow: ReadonlySet<Role>;
  /** "student": the redesigned student portal frame (batch 3). Other areas keep AppShell. */
  shell?: "app" | "student";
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
export function SignedInArea({ areaLabel, navItems, allow, shell = "app", children }: SignedInAreaProps) {
  const gated = (
    <Suspense fallback={<GateFallback />}>
      <SessionGate allow={allow}>
        <SessionRefresher />
        {children}
      </SessionGate>
    </Suspense>
  );
  if (shell === "student") {
    return (
      <StudentShell
        account={
          <Suspense fallback={<span aria-hidden="true" className="h-11 w-24" />}>
            <PortalAccount allow={allow} />
          </Suspense>
        }
        sidebarNav={
          <Suspense fallback={<PortalSidebarSkeleton />}>
            <PortalSidebar allow={allow} />
          </Suspense>
        }
        tabBar={
          <Suspense fallback={<PortalTabBarSkeleton />}>
            <PortalTabs allow={allow} signOut={<SignOutButton />} />
          </Suspense>
        }
        signOutDark={<SignOutButton tone="dark" />}
      >
        {gated}
      </StudentShell>
    );
  }
  return (
    <AppShell areaLabel={areaLabel} navItems={navItems} actions={<SignOutButton />}>
      {gated}
    </AppShell>
  );
}
