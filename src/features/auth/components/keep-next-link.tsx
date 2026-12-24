"use client";

import Link from "next/link";
import { type ReactNode, useSyncExternalStore } from "react";

const subscribe = () => () => undefined;

/** A link between the log-in and sign-up pages that keeps `?next=`, so the person still lands where they were going. */
export function KeepNextLink({ href, children }: { href: "/login" | "/register"; children: ReactNode }) {
  const next = useSyncExternalStore(subscribe, () => new URLSearchParams(window.location.search).get("next"), () => null);
  return <Link href={next ? `${href}?next=${encodeURIComponent(next)}` : href}>{children}</Link>;
}
