import type { ReactNode } from "react";

import { PortalSidebarNav } from "@/components/layout/portal-shell";
import { PortalTabBar } from "@/components/navigation/portal-tab-bar";
import { portalNavFor } from "@/constants/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import type { Role } from "@/lib/permissions/roles";

/**
 * The portal menu for the signed-in role. Reads the same per-request session as the header
 * (getCurrentUser is cached), so no extra query. Frontend only: pages keep their own checks.
 * Renders nothing for signed-out visitors or other roles.
 */
async function roleOf(allow: ReadonlySet<Role>): Promise<Role | null> {
  const user = await getCurrentUser();
  return user && allow.has(user.role) ? user.role : null;
}

/** Renders its children only for a signed-in role in `allow`, so an area's label and menu never flash for anyone else. */
export async function ForRole({ allow, children }: { allow: ReadonlySet<Role>; children: ReactNode }) {
  return (await roleOf(allow)) ? children : null;
}

export async function PortalSidebar({ allow, label }: { allow: ReadonlySet<Role>; label: string }) {
  const role = await roleOf(allow);
  return role ? <PortalSidebarNav nav={portalNavFor(role)} label={label} /> : null;
}

export async function PortalTabs({ allow, signOut, label }: { allow: ReadonlySet<Role>; signOut: ReactNode; label: string }) {
  const role = await roleOf(allow);
  if (!role) return null;
  const nav = portalNavFor(role);
  return <PortalTabBar tabs={nav.tabs} more={nav.phoneMore} signOut={signOut} label={label} />;
}
