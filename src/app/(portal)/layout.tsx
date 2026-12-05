import { type ReactNode, Suspense } from "react";

import { PORTAL_NAV } from "@/constants/navigation";
import { GuardianBanner } from "@/features/auth/components/guardian-banner";
import { SignedInArea } from "@/features/auth/components/signed-in-area";
import { ArchieLauncher } from "@/features/knowledge-base/components/archie-launcher";
import type { Role } from "@/lib/permissions/roles";

const ALLOWED: ReadonlySet<Role> = new Set<Role>(["student", "parent"]);

type LayoutProps = {
  children: ReactNode;
};

// Signed-out visitors go to /login; other roles get a 404. Data is still
// checked again in every Server Action and Route Handler (RBAC-01).
export default function PortalLayout({ children }: LayoutProps) {
  return (
    <SignedInArea areaLabel="Student portal" navItems={PORTAL_NAV} allow={ALLOWED} shell="portal">
      <Suspense fallback={null}>
        <GuardianBanner />
      </Suspense>
      {children}
      {/* Inside the student/parent gate, so other roles never get it. */}
      <ArchieLauncher placement="portal" />
    </SignedInArea>
  );
}
