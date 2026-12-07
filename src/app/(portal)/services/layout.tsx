import type { ReactNode } from "react";

import { StudentOnly } from "@/features/auth/components/student-only";

/** QA #38: a student-only section; parents get a 404 (their pages are in PARENT_PAGES). */
export default function StudentOnlyLayout({ children }: { children: ReactNode }) {
  return <StudentOnly>{children}</StudentOnly>;
}
