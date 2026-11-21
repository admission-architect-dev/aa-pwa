import type { MetadataRoute } from "next";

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
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  return { rules: [{ userAgent: "*", allow: "/", disallow: PRIVATE_PATHS }], sitemap: `${base}/sitemap.xml` };
}
