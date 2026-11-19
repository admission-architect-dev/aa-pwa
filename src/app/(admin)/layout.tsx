import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { ADMIN_NAV } from "@/constants/navigation";

type AdminLayoutProps = {
  children: ReactNode;
};

// Access control is not enforced here yet: it depends on the backend
// session contract. When it exists, verify the session and role on the
// server (data layer / actions), not only in this layout or proxy.ts.
export default function AdminLayout({ children }: AdminLayoutProps) {
  return (
    <AppShell areaLabel="Admin" navItems={ADMIN_NAV}>
      {children}
    </AppShell>
  );
}
