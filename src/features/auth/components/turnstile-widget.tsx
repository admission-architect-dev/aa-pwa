"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

/** Cloudflare's published test site key (always passes); used only when no real key is configured. */
const TEST_SITE_KEY = "1x00000000000000000000AA";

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
    if (!loaded || !api || !container.current) return;
    const widgetId = api.render(container.current, {
      sitekey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? TEST_SITE_KEY,
      callback: (token) => onToken(token),
      "expired-callback": () => onToken(null),
    });
    return () => api.remove(widgetId);
  }, [loaded, onToken]);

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
