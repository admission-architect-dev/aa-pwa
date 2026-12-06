import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { getCurrentUser } from "@/lib/auth/current-user";
import type { Role } from "@/lib/permissions/roles";

/** Where /partner, /mentor or /admin sends someone: their dashboard only if the area is theirs. */
export function areaHomeTarget(role: Role | null, allow: ReadonlySet<Role>, dashboard: string): { go: string } | "login" | "not-found" {
  if (!role) return "login";
  return allow.has(role) ? { go: dashboard } : "not-found";
}

async function Route({ allow, dashboard }: { allow: ReadonlySet<Role>; dashboard: string }): Promise<null> {
  const user = await getCurrentUser();
  const target = areaHomeTarget(user?.role ?? null, allow, dashboard);
  if (target === "login") redirect("/login");
  if (target === "not-found") notFound();
  redirect(target.go);
}

/**
 * The bare area address (e.g. /partner). The area layout already shows "Page not found" to
 * other roles; this checks again so the redirect never reveals the area to them.
 */
export function AreaHome({ allow, dashboard }: { allow: ReadonlySet<Role>; dashboard: string }) {
  return (
    <Suspense fallback={null}>
      <Route allow={allow} dashboard={dashboard} />
    </Suspense>
  );
}
