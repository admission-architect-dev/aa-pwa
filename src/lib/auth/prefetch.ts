import { isSignedInArea } from "@/proxy";

/**
 * `prefetch` for a <Link> on a public page. Links into signed-in areas are not prefetched: for a
 * visitor without a session the prefetch only fetches a redirect to /login, which wastes a request
 * and logs an error in the console (Lighthouse best practices). Everything else keeps the default.
 */
export function prefetchFor(href: string): false | undefined {
  const pathname = href.split(/[?#]/)[0];
  return isSignedInArea(pathname) ? false : undefined;
}
