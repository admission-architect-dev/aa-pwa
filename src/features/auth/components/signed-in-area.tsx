import { type ReactNode, Suspense } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { PortalShell, PortalSidebarSkeleton, PortalTabBarSkeleton } from "@/components/layout/portal-shell";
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
  /** "portal": the redesigned portal frame (students, parents, mentors). Other areas keep AppShell. */
  shell?: "app" | "portal";
  /** Label under the logo in the portal sidebar, e.g. "Mentor". */
  sidebarLabel?: string;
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
export function SignedInArea({ areaLabel, navItems, allow, shell = "app", sidebarLabel, children }: SignedInAreaProps) {
  const gated = (
    <Suspense fallback={<GateFallback />}>
      <SessionGate allow={allow}>
        <SessionRefresher />
        {children}
      </SessionGate>
    </Suspense>
  );
  if (shell === "portal") {
    return (
      <PortalShell
        areaLabel={sidebarLabel}
        account={
          <Suspense fallback={<span aria-hidden="true" className="h-11 w-24" />}>
            <PortalAccount allow={allow} />
          </Suspense>
        }
        sidebarNav={
          <Suspense fallback={<PortalSidebarSkeleton />}>
            <PortalSidebar allow={allow} label={areaLabel} />
          </Suspense>
        }
        tabBar={
          <Suspense fallback={<PortalTabBarSkeleton />}>
            <PortalTabs allow={allow} signOut={<SignOutButton />} label={areaLabel} />
          </Suspense>
        }
        signOutDark={<SignOutButton tone="dark" />}
      >
        {gated}
      </PortalShell>
    );
  }
  return (
    <AppShell areaLabel={areaLabel} navItems={navItems} actions={<SignOutButton />}>
      {gated}
    </AppShell>
  );
}
