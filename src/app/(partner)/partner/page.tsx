import type { Metadata } from "next";

import { AreaHome } from "@/features/auth/components/area-home";
import type { Role } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Partner", robots: { index: false, follow: false } };

const ALLOWED: ReadonlySet<Role> = new Set<Role>(["partner"]);

/** /partner goes to the dashboard for partners; everyone else still gets "Page not found". */
export default function PartnerAreaPage() {
  return <AreaHome allow={ALLOWED} dashboard="/partner/dashboard" />;
}
