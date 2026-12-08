import type { Metadata } from "next";

import { AreaHome } from "@/features/auth/components/area-home";
import type { Role } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Mentor", robots: { index: false, follow: false } };

const ALLOWED: ReadonlySet<Role> = new Set<Role>(["mentor"]);

/** /mentor goes to the dashboard for mentors; everyone else still gets "Page not found". */
export default function MentorAreaPage() {
  return <AreaHome allow={ALLOWED} dashboard="/mentor/dashboard" />;
}
