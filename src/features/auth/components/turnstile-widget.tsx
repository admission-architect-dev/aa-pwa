"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

/** Cloudflare's published test site key (always passes): development only. */
const TEST_SITE_KEY = "1x00000000000000000000AA";
/** Inlined at build time, so a production build without it must not fall back to the test key. */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? (process.env.NODE_ENV === "production" ? null : TEST_SITE_KEY);

type TurnstileApi = {
  render: (element: HTMLElement, options: { sitekey: string; callback: (token: string) => void; "expired-callback": () => void }) => string;
  remove: (widgetId: string) => void;
};

function turnstileApi(): TurnstileApi | undefined {
  return (window as Window & { turnstile?: TurnstileApi }).turnstile;
}

/** Cloudflare Turnstile check, shown only after many failed sign-ins from one network (AUTH-03). */
export function TurnstileWidget({ onToken }: { onToken: (token: string | null) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(() => typeof window !== "undefined" && Boolean(turnstileApi()));

  useEffect(() => {
    const api = turnstileApi();
    if (!loaded || !api || !container.current || !SITE_KEY) return;
    const widgetId = api.render(container.current, {
      sitekey: SITE_KEY,
      callback: (token) => onToken(token),
      "expired-callback": () => onToken(null),
    });
    return () => api.remove(widgetId);
  }, [loaded, onToken]);

  if (!SITE_KEY) {
    return <p className="text-sm text-danger">The security check isn&apos;t available right now. Please try again later.</p>;
  }
  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={() => setLoaded(true)}
      />
      <div ref={container} />
    </>
  );
}
