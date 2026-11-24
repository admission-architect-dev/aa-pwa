import "server-only";

import { notFound, redirect } from "next/navigation";

import type { Permission } from "@/lib/permissions/permissions";

import { getCurrentUser } from "./current-user";
import type { SessionUser } from "./session";

/**
 * For Server Components that show someone's own data. Signed-out visitors go to
 * /login. This only decides what a page renders: Server Actions and Route
 * Handlers check again through the shared access check (RBAC-01).
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Like requireUser, and answers 404 (not 403) to someone without the permission. */
export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!user.permissions.has(permission)) notFound();
  return user;
}
