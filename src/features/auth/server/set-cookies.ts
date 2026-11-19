import "server-only";

import { parseSetCookieHeader } from "better-auth/cookies";

import type { CookieJar } from "@/lib/http/cookie-jar";

/** Copies Better Auth's Set-Cookie headers into our cookie jar (Server Actions set them on the response). */
export function applySetCookies(setCookie: string | null, jar: CookieJar): void {
  if (!setCookie) return;
  for (const [name, attributes] of parseSetCookieHeader(setCookie)) {
    const maxAge = attributes["max-age"];
    if (attributes.value === "" || maxAge === 0) {
      jar.delete(name);
      continue;
    }
    jar.set(name, attributes.value, {
      httpOnly: attributes.httponly === true,
      secure: attributes.secure === true,
      sameSite: attributes.samesite === "strict" ? "strict" : "lax",
      path: attributes.path ?? "/",
      ...(maxAge === undefined ? {} : { maxAge }),
    });
  }
}
