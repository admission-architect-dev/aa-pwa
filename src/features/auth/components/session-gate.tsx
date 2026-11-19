import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { getCurrentUser } from "@/lib/auth/current-user";
import type { Role } from "@/lib/permissions/roles";

type SessionGateProps = {
  /** Roles allowed in this area. Anyone else signed in gets a 404, not a hint that the area exists. */
  allow: ReadonlySet<Role>;
  children: ReactNode;
};

/**
 * Keeps signed-out visitors out of signed-in areas (redirect to log-in) and
 * other roles out of role areas. Render it inside a Suspense boundary: it
 * reads the request's cookies.
 */
export async function SessionGate({ allow, children }: SessionGateProps) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!allow.has(user.role)) notFound();
  return children;
}
