import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { PARTNER_NAV } from "@/constants/navigation";

type PartnerLayoutProps = {
  children: ReactNode;
};

// Access control is not enforced here yet: it depends on the backend
// session contract. When it exists, verify the session and role on the
// server (data layer / actions), not only in this layout or proxy.ts.
export default function PartnerLayout({ children }: PartnerLayoutProps) {
  return (
    <AppShell areaLabel="Partner" navItems={PARTNER_NAV}>
      {children}
    </AppShell>
  );
}
