import type { Permission } from "@/lib/permissions/permissions";
import type { Role } from "@/lib/permissions/roles";

/** The signed-in caller, as seen by the shared access check. */
export type SessionUser = {
  id: string;
  role: Role;
  permissions: ReadonlySet<Permission>;
};

/**
 * Reads the signed-in user from the request.
 *
 * AUTH isn't built yet (the auth library is SRD open decision #12), so nobody
 * is signed in: every "authenticated" or "permission" entry point answers 401.
 * The AUTH branch replaces this with the library's database-session lookup.
 */
export async function getSessionUser(headers: Headers): Promise<SessionUser | null> {
  void headers;
  return null;
}
