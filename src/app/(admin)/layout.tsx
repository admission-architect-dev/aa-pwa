import type { ReactNode } from "react";

import { ADMIN_NAV } from "@/constants/navigation";
import { SignedInArea } from "@/features/auth/components/signed-in-area";
import type { Role } from "@/lib/permissions/roles";

const ALLOWED: ReadonlySet<Role> = new Set<Role>(["admin", "super_admin"]);
// ADM-01: Admin role (MFA arrives with AUTH branch 4). Where Content Editors work is [TBC] (risk R19).

type LayoutProps = {
  children: ReactNode;
};

// Signed-out visitors go to /login; other roles get a 404. Data is still
// checked again in every Server Action and Route Handler (RBAC-01).
export default function AdminLayout({ children }: LayoutProps) {
  return (
    <SignedInArea areaLabel="Admin" navItems={ADMIN_NAV} allow={ALLOWED} shell="portal" sidebarLabel="Admin">
      {children}
    </SignedInArea>
  );
}
