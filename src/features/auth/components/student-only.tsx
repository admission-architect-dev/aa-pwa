import { type ReactNode, Suspense } from "react";

import type { Role } from "@/lib/permissions/roles";

import { SessionGate } from "./session-gate";

const STUDENTS: ReadonlySet<Role> = new Set<Role>(["student"]);

/**
 * QA #38: the portal lets students and parents in, but parents only use the pages in their
 * menu (PARENT_PAGES in constants/navigation). Student-only sections wrap their pages in this,
 * so a parent who types the address gets the same 404 as any other role.
 */
export function StudentOnly({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <SessionGate allow={STUDENTS}>{children}</SessionGate>
    </Suspense>
  );
}
