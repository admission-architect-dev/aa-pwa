import type { MetadataRoute } from "next";

import { SITE_CONFIG } from "@/config/site";

/**
 * Web App Manifest (SRD 2.1 PWA layer), served at /manifest.webmanifest and
 * linked automatically. The service worker is public/sw.js (SRD 5.6, no package).
 * Colours match the placeholder tokens in globals.css. Icons are the Admission
 * Architect emblem (public/images/brand/logo-emblem.png) on white.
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
      { name: "Ask Archie", url: "/ai-assistant" },
    ],
    display: "standalone",
    background_color: "#f4f7fa",
    theme_color: "#0f3152",
    // PNG icons for launchers that don't take SVG (Android, Windows); the SVGs wrap the same emblem image.
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/maskable-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
