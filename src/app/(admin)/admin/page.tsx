import type { Metadata } from "next";

import { AreaHome } from "@/features/auth/components/area-home";
import type { Role } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

const ALLOWED: ReadonlySet<Role> = new Set<Role>(["admin", "super_admin"]);

/** /admin goes to the dashboard for admins; everyone else still gets "Page not found". */
export default function AdminAreaPage() {
  return <AreaHome allow={ALLOWED} dashboard="/admin/dashboard" />;
}
