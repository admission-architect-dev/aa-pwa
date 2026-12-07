import { parentMayOpen } from "@/constants/navigation";
import type { Role } from "@/lib/permissions/roles";

import { homePathFor } from "./session-policy";

/**
 * QA #35: where to send someone after they log in, when they arrived from a page that
 * needed it (`/login?next=/university-finder?country=GB`). Never an open redirect: only a
 * path on this site (one leading "/", no "//", no backslash, no scheme), and only inside
 * the signed-in person's own area. Anything else gives their normal home.
 */
const SAFE_PATH = /^\/(?![/\\])[A-Za-z0-9\-._~/]*(\?[A-Za-z0-9\-._~=&%+]*)?$/;
const MAX_LENGTH = 300;

/** Areas that belong to one kind of account; other people are sent home instead. */
const AREAS: readonly { prefix: string; roles: readonly Role[] }[] = [
  { prefix: "/admin", roles: ["admin", "super_admin"] },
  { prefix: "/mentor", roles: ["mentor"] },
  { prefix: "/partner", roles: ["partner"] },
  { prefix: "/studio", roles: ["content_editor", "admin", "super_admin"] },
];

/** The path itself is safe to put in a link (shape only, no role check). */
export function isSafeNextPath(raw: unknown): raw is string {
  return typeof raw === "string" && raw.length <= MAX_LENGTH && SAFE_PATH.test(raw) && !raw.startsWith("/login") && !raw.startsWith("/api/");
}

function inArea(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** `next` if it's safe for this role, otherwise the role's home. */
export function nextPathFor(role: Role, raw: unknown): string {
  const home = homePathFor(role);
  if (!isSafeNextPath(raw)) return home;
  const pathname = raw.split("?")[0] ?? "";
  const area = AREAS.find((candidate) => inArea(pathname, candidate.prefix));
  if (area && !area.roles.includes(role)) return home;
  // Pages outside those areas are the student portal (parents: their own pages only).
  if (!area && role !== "student" && role !== "parent") return home;
  if (role === "parent" && !parentMayOpen(pathname)) return home;
  return raw;
}

/** `/login?next=…` for a page someone tried to open while signed out. */
export function loginPathFor(raw: string): string {
  return isSafeNextPath(raw) ? `/login?next=${encodeURIComponent(raw)}` : "/login";
}
