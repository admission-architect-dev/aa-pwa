import type { ReactNode } from "react";

import { STUDIO_NAV } from "@/constants/navigation";
import { SignedInArea } from "@/features/auth/components/signed-in-area";
import type { Role } from "@/lib/permissions/roles";

const ALLOWED: ReadonlySet<Role> = new Set<Role>(["content_editor", "admin", "super_admin"]);

type LayoutProps = {
  children: ReactNode;
};

// Content Studio: keeps editors out of the admin console. Signed-out visitors go to
// /login; other roles get a 404. Every action checks `content:manage` again (RBAC-01).
export default function StudioLayout({ children }: LayoutProps) {
  return (
    <SignedInArea areaLabel="Content Studio" navItems={STUDIO_NAV} allow={ALLOWED}>
      {children}
    </SignedInArea>
  );
}
