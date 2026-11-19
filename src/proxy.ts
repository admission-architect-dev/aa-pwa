import { NextResponse } from "next/server";

/**
 * Runs before matching requests (Next.js 16 `proxy`, formerly middleware).
 *
 * Convenience only (SRD 2.4): it may later redirect signed-out visitors away
 * from signed-in areas, but it is never the access check. Every Server Action,
 * Route Handler and data read checks the session and permission itself.
 * No auth logic here until the AUTH module exists.
 */
export function proxy() {
  return NextResponse.next();
}

export const config = {
  // Skip static files, images and anything with a file extension.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)"],
};
