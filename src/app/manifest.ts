import type { MetadataRoute } from "next";

import { SITE_CONFIG } from "@/config/site";

/**
 * Web App Manifest (SRD 2.1 PWA layer), served at /manifest.webmanifest and
 * linked automatically. The service worker is public/sw.js (SRD 5.6, no package).
 * Colours match the placeholder tokens in globals.css; icons are placeholders
 * until the business supplies a logo.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_CONFIG.name,
    short_name: SITE_CONFIG.shortName,
    description: SITE_CONFIG.description,
    id: "/",
    start_url: "/dashboard",
    scope: "/",
    orientation: "portrait-primary",
    categories: ["education"],
    shortcuts: [
      { name: "Dashboard", url: "/dashboard" },
      { name: "Mock tests", url: "/mock-tests" },
      { name: "AI assistant", url: "/ai-assistant" },
    ],
    display: "standalone",
    background_color: "#f6f8fa",
    theme_color: "#087e8b",
    icons: [
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/maskable-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
