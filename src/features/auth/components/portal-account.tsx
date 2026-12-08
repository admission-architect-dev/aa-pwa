import { Bell } from "lucide-react";
import Link from "next/link";

import { countUnread } from "@/features/notifications/server/notification-center";
import { getOwnProfile } from "@/features/profiles/server/profile";
import { getCurrentUser } from "@/lib/auth/current-user";
import type { Role } from "@/lib/permissions/roles";

/** "Ayesha Khan" → "AK"; one word → its first letter; words without letters ("(test)", "-") are skipped; none → "?". */
export function initialsOf(name: string): string {
  const firsts = name
    .trim()
    .split(/\s+/)
    .map((word) => word.match(/\p{L}/u)?.[0])
    .filter((letter): letter is string => Boolean(letter));
  if (firsts.length === 0) return "?";
  const letters = firsts.length === 1 ? firsts[0]! : `${firsts[0]!}${firsts.at(-1)!}`;
  return letters.toUpperCase();
}

/** The bell's accessible name, so the count is never shown by a badge alone. */
export function unreadLabel(count: number): string {
  if (count <= 0) return "Notifications, none unread";
  return `Notifications, ${count} unread`;
}

/**
 * Bell with unread count and the initials (A-Dashboard header). Mentors get only their initials
 * and name (linked: false): the notifications and profile pages are in the student area.
 */
export function PortalAccountView({ name, unread, linked = true }: { name: string; unread: number; linked?: boolean }) {
  if (!linked) {
    return (
      <p className="inline-flex min-h-11 max-w-[14rem] items-center gap-2 text-sm font-semibold text-brand">
        <span aria-hidden="true" className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand text-[0.8125rem] font-bold text-white">
          {initialsOf(name)}
        </span>
        <span className="sr-only sm:not-sr-only sm:truncate">{name || "Signed in"}</span>
      </p>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <Link
        href="/notifications"
        aria-label={unreadLabel(unread)}
        className="relative inline-flex size-11 items-center justify-center rounded-full text-brand hover:bg-canvas"
      >
        <Bell aria-hidden="true" className="size-5" />
        {unread > 0 ? (
          <span aria-hidden="true" className="absolute top-1 right-0.5 min-w-5 rounded-full bg-danger px-1 text-center text-[0.6875rem] leading-5 font-bold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </Link>
      <Link href="/profile" className="inline-flex min-h-11 max-w-[14rem] items-center gap-2 rounded-full pr-1 text-sm font-semibold text-brand no-underline hover:bg-canvas sm:pr-3">
        <span aria-hidden="true" className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand text-[0.8125rem] font-bold text-white">
          {initialsOf(name)}
        </span>
        <span className="sr-only sm:not-sr-only sm:truncate">{name || "Your profile"}</span>
        <span className="sr-only">, profile</span>
      </Link>
    </div>
  );
}

/**
 * Streams in after the session check: renders nothing for signed-out visitors or other roles,
 * so no name or count shows before SessionGate has passed. Reads only through existing functions.
 */
export async function PortalAccount({ allow }: { allow: ReadonlySet<Role> }) {
  const user = await getCurrentUser();
  if (!user || !allow.has(user.role)) return null;
  if (user.role === "mentor" || user.role === "partner" || user.role === "admin" || user.role === "super_admin") {
    const profile = await getOwnProfile(user);
    return <PortalAccountView name={profile.name} unread={0} linked={false} />;
  }
  const [profile, unread] = await Promise.all([getOwnProfile(user), countUnread(user)]);
  return <PortalAccountView name={profile.name} unread={unread} />;
}
