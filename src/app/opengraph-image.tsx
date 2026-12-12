import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { SITE_CONFIG } from "@/config/site";
import { listShortNames } from "@/features/destinations/lib";
import { SHARE_IMAGE } from "@/lib/seo/page-metadata";

/**
 * The share image for every page (Open Graph and, through twitter-image.tsx, X/Twitter).
 * Generated once at build time. Brand colours from docs/design/README.md.
 */
export const alt = SHARE_IMAGE.alt;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const logo = await readFile(join(process.cwd(), "public/icons/icon-512.png"));
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 64, padding: "0 96px", background: "#0F3152" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 300,
            height: 360,
            borderRadius: "150px 150px 32px 32px",
            background: "#FFFFFF",
            flexShrink: 0,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain img only */}
          <img src={logoSrc} width={240} height={240} alt="" />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24, width: 644 }}>
          <div style={{ display: "flex", fontSize: 60, fontWeight: 800, lineHeight: 1.05, color: "#FFFFFF" }}>{SITE_CONFIG.name}</div>
          <div style={{ display: "flex", width: 120, height: 6, background: "#CFA96E" }} />
          <div style={{ display: "flex", fontSize: 34, lineHeight: 1.35, color: "#DCE6F0" }}>
            {`Study-abroad guidance, tools and mentors for the ${listShortNames()}`}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
