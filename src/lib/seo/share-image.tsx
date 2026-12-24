import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };

/** The branded share image: logo, title and one line. Brand colours from docs/design/README.md. */
export async function shareImage(title: string, line: string): Promise<ImageResponse> {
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
          <div style={{ display: "flex", fontSize: 60, fontWeight: 800, lineHeight: 1.05, color: "#FFFFFF" }}>{title}</div>
          <div style={{ display: "flex", width: 120, height: 6, background: "#CFA96E" }} />
          <div style={{ display: "flex", fontSize: 34, lineHeight: 1.35, color: "#DCE6F0" }}>
            {line}
          </div>
        </div>
      </div>
    ),
    SHARE_IMAGE_SIZE,
  );
}
