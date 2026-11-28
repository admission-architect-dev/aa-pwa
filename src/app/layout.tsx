import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";

import { SITE_CONFIG } from "@/config/site";
import { ServiceWorkerRegistration } from "@/features/notifications/components/app-install";

import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  // Absolute base for canonical and social URLs. APP_URL is a public value (not a secret).
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: {
    default: SITE_CONFIG.name,
    template: `%s | ${SITE_CONFIG.name}`,
  },
  description: SITE_CONFIG.description,
  applicationName: SITE_CONFIG.name,
  // iPhone "Add to Home Screen" opens full screen with this name. The icon is src/app/apple-icon.png (180 px PNG; iOS ignores SVG icons).
  appleWebApp: { capable: true, title: SITE_CONFIG.shortName, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  // Keep in sync with --color-brand in globals.css.
  themeColor: "#087e8b",
};

type RootLayoutProps = {
  children: ReactNode;
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en" className={jakarta.variable}>
      <body>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold focus:shadow"
        >
          Skip to main content
        </a>
        {children}
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
