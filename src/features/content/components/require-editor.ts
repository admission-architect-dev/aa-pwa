import "server-only";

import { notFound, redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/current-user";
import type { SessionUser } from "@/lib/auth/session";

/** Server-side check for Studio pages. Layouts alone never protect data (RBAC-01). */
export async function requireContentEditor(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.permissions.has("content:manage")) notFound();
  return user;
}
