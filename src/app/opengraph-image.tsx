import { SITE_CONFIG } from "@/config/site";
import { listShortNames } from "@/features/destinations/lib";
import { SHARE_IMAGE } from "@/lib/seo/page-metadata";
import { shareImage } from "@/lib/seo/share-image";

/**
 * The share image for every page without its own (Open Graph and, through
 * twitter-image.tsx, X/Twitter). Generated once at build time.
 */
export const alt = SHARE_IMAGE.alt;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return shareImage(SITE_CONFIG.name, `Study-abroad guidance, tools and mentors for the ${listShortNames()}`);
}
