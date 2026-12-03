import type { ReactNode } from "react";

import { PARTNER_NAV } from "@/constants/navigation";
import { SignedInArea } from "@/features/auth/components/signed-in-area";
import type { Role } from "@/lib/permissions/roles";

const ALLOWED: ReadonlySet<Role> = new Set<Role>(["partner"]);

type LayoutProps = {
  children: ReactNode;
};

// Signed-out visitors go to /login; other roles get a 404. Data is still
// checked again in every Server Action and Route Handler (RBAC-01).
export default function PartnerLayout({ children }: LayoutProps) {
  return (
    <SignedInArea areaLabel="Partner" navItems={PARTNER_NAV} allow={ALLOWED} shell="portal" sidebarLabel="Partner">
      {children}
    </SignedInArea>
  );
}
