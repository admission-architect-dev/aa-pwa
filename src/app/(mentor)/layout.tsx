import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { MENTOR_NAV } from "@/constants/navigation";

type MentorLayoutProps = {
  children: ReactNode;
};

// Access control is not enforced here yet: it depends on the backend
// session contract. When it exists, verify the session and role on the
// server (data layer / actions), not only in this layout or proxy.ts.
export default function MentorLayout({ children }: MentorLayoutProps) {
  return (
    <AppShell areaLabel="Mentor" navItems={MENTOR_NAV}>
      {children}
    </AppShell>
  );
}
