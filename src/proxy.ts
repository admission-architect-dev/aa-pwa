import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

import { loginPathFor } from "@/lib/auth/next-path";
import { stagingGate } from "@/lib/http/staging-gate";

/**
 * Runs before matching requests (Next.js 16 `proxy`, formerly middleware).
 *
 * Convenience only (SRD 2.4), never the access check: every page, Server Action,
 * Route Handler and data read still checks the session and permission itself.
 *
 * QA #35: a visitor with no session cookie who opens a signed-in page is sent to
 * `/login?next=<that page>`, so logging in brings them back to it (for example a
 * finder link from a destination page). A cookie that turns out to be invalid is
 * still refused by the page itself, which sends them to plain `/login`.
 */
const SIGNED_IN_AREAS = [
  // Student and parent portal (src/app/(portal)).
  "/ai-assistant",
  "/career-test",
  "/command-center",
  "/dashboard",
  "/documents",
  "/guardian",
  "/help",
  "/internships",
  "/mentorship",
  "/mock-tests",
  "/notifications",
  "/payments",
  "/profile",
  "/services",
  "/settings",
  "/speaking",
  "/test-prep",
  "/university-finder",
  // Staff and partner areas.
  "/admin",
  "/mentor",
  "/partner",
  "/studio",
] as const;

export function isSignedInArea(pathname: string): boolean {
  return SIGNED_IN_AREAS.some((area) => pathname === area || pathname.startsWith(`${area}/`));
}

/**
 * R150: our forms are sent by JavaScript. Pressed before it has loaded, the browser posts the
 * form to the page's own address instead, and Vercel answers that with an empty 405 page. No
 * page reads such a post (Server Actions send `next-action` or multipart; webhooks and one-click
 * unsubscribe are under /api), so the page is simply loaded again.
 */
function isEarlyFormPost(request: NextRequest): boolean {
  return (
    request.method === "POST" &&
    !request.nextUrl.pathname.startsWith("/api/") &&
    !request.headers.has("next-action") &&
    (request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/x-www-form-urlencoded")
  );
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Decision #9: the shared staging password (only when STAGING_PASSWORD is set).
  // Checked first, so a locked staging site never reveals which pages exist.
  const locked = await stagingGate({ headers: request.headers, pathname }, process.env.STAGING_PASSWORD?.trim());
  if (locked) return locked;

  // Before the login redirect below: its 307 would make the browser send the fields again; 303 drops them.
  if (isEarlyFormPost(request)) return NextResponse.redirect(new URL(request.url), 303);

  if (isSignedInArea(pathname) && !getSessionCookie(request, { cookiePrefix: "aa" })) {
    return NextResponse.redirect(new URL(loginPathFor(`${pathname}${search}`), request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Skip static files, images and anything with a file extension.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)"],
};
