import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

import { ARTICLE_TYPE_PATHS, isArticleSlug } from "@/features/content/constants/article.constants";
import { VIRTUAL_INTERNSHIPS_PATH } from "@/features/content/constants/services";
import { getInternshipCourse } from "@/features/content/constants/virtual-internships";
import { getDestination, getEligibleTag, HUB_PATH } from "@/features/destinations/lib";
import { isExamSlug, PRACTICE_TESTS_PATH } from "@/features/practice-tests/exams";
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

/**
 * An address under /virtual-internships-for-students that isn't one of the courses. The page itself
 * can only answer 200 with "Page not found" (its shell has started streaming by then), so the proxy
 * sends these to an address with no route, which gives a real 404 (Next.js docs, loading.js, "Status codes").
 */
function isUnknownInternship(pathname: string): boolean {
  if (!pathname.startsWith(`${VIRTUAL_INTERNSHIPS_PATH}/`)) return false;
  return !getInternshipCourse(pathname.slice(VIRTUAL_INTERNSHIPS_PATH.length + 1));
}

/** The same for an address under /practice-tests that isn't one of the exams (its share image is). */
function isUnknownExam(pathname: string): boolean {
  if (!pathname.startsWith(`${PRACTICE_TESTS_PATH}/`)) return false;
  const [slug = "", rest] = pathname.slice(PRACTICE_TESTS_PATH.length + 1).split("/");
  return !(slug === "opengraph-image" || isExamSlug(slug)) || (rest !== undefined && rest !== "opengraph-image");
}

/**
 * The same for /study-in: a country with no published page (made up, or still a draft) and a
 * "best for" shortlist that doesn't exist or has too few countries. Read from the destination
 * data, so publishing a country needs no change here.
 */
function isUnknownDestination(pathname: string): boolean {
  if (!pathname.startsWith(`${HUB_PATH}/`)) return false;
  const [slug = "", tag, ...rest] = pathname.slice(HUB_PATH.length + 1).split("/");
  if (slug === "best-for") return rest.length > 0 || !getEligibleTag(tag ?? "");
  return tag !== undefined || !getDestination(slug);
}

/**
 * An address under /guides or /insights that no article could have. Whether a well-formed address
 * has an article is the page's to find out: looking it up here would add a database read to every
 * article visit, so a well-formed unknown one keeps its 200 with "Page not found" and noindex.
 */
function malformedArticlePath(pathname: string): string | null {
  const section = Object.values(ARTICLE_TYPE_PATHS).find((path) => pathname.startsWith(`${path}/`));
  return section && !isArticleSlug(pathname.slice(section.length + 1)) ? section : null;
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
  if (isUnknownInternship(pathname)) return NextResponse.rewrite(new URL(`${VIRTUAL_INTERNSHIPS_PATH}/unknown/not-found`, request.url));
  if (isUnknownExam(pathname)) return NextResponse.rewrite(new URL(`${PRACTICE_TESTS_PATH}/unknown/not-found`, request.url));
  if (isUnknownDestination(pathname)) return NextResponse.rewrite(new URL(`${HUB_PATH}/unknown/not-found`, request.url));
  const articleSection = malformedArticlePath(pathname);
  if (articleSection) return NextResponse.rewrite(new URL(`${articleSection}/unknown/not-found`, request.url));
  return NextResponse.next();
}

export const config = {
  // Skip static files, images and anything with a file extension.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)"],
};
