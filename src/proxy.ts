import { type NextRequest, NextResponse } from "next/server";

import { stagingGate } from "@/lib/http/staging-gate";

/**
 * Runs before matching requests (Next.js 16 `proxy`, formerly middleware).
 *
 * Convenience only (SRD 2.4): it may later redirect signed-out visitors away
 * from signed-in areas, but it is never the access check. Every Server Action,
 * Route Handler and data read checks the session and permission itself.
 * No auth logic here until the AUTH module exists.
 */
export async function proxy(request: NextRequest) {
  // Decision #9: the shared staging password (only when STAGING_PASSWORD is set).
  const locked = await stagingGate({ headers: request.headers, pathname: request.nextUrl.pathname }, process.env.STAGING_PASSWORD?.trim());
  if (locked) return locked;
  return NextResponse.next();
}

export const config = {
  // Skip static files, images and anything with a file extension.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)"],
};
