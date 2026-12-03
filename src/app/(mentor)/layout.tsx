import type { ReactNode } from "react";

import { MENTOR_NAV } from "@/constants/navigation";
import { SignedInArea } from "@/features/auth/components/signed-in-area";
import type { Role } from "@/lib/permissions/roles";

const ALLOWED: ReadonlySet<Role> = new Set<Role>(["mentor"]);

type LayoutProps = {
  children: ReactNode;
};

// Signed-out visitors go to /login; other roles get a 404. Data is still
// checked again in every Server Action and Route Handler (RBAC-01).
export default function MentorLayout({ children }: LayoutProps) {
  return (
    <SignedInArea areaLabel="Mentor" navItems={MENTOR_NAV} allow={ALLOWED} shell="portal" sidebarLabel="Mentor">
      {children}
    </SignedInArea>
  );
}
