import type { ReactNode } from "react";

import { StudentOnly } from "@/features/auth/components/student-only";

/**
 * QA #38: a student-only section. QA #37: /guardian is where a student asks a parent for
 * approval; a parent who lands here is sent to their own home (linked children), not a 404.
 */
export default function GuardianLayout({ children }: { children: ReactNode }) {
  return <StudentOnly parentsTo="/dashboard">{children}</StudentOnly>;
}
