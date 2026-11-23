import type { MetadataRoute } from "next";

import { isStaging } from "@/config/search-visibility";
import { PORTAL_NAV } from "@/constants/navigation";

const PRIVATE_PATHS = [
  "/admin/",
  "/studio",
  "/mentor/",
  "/partner/",
  "/api/",
  "/two-step",
  "/finish-account",
  "/continue",
  "/guardian-consent",
  "/verify-email",
  "/reset-password",
  "/unsubscribe",
  ...PORTAL_NAV.map((item) => item.href),
];

export default function robots(): MetadataRoute.Robots {
  // R69: crawlers must be able to fetch staging pages to see their noindex header.
  if (isStaging(process.env.APP_ENV)) return { rules: { userAgent: "*", allow: "/" } };
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  return { rules: [{ userAgent: "*", allow: "/", disallow: PRIVATE_PATHS }], sitemap: `${base}/sitemap.xml` };
}
