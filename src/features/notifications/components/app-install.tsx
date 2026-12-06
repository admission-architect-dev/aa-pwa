"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";

import { subscribePush, unsubscribePush } from "../server/actions";

type ServiceWorkerHost = Pick<ServiceWorkerContainer, "register" | "getRegistrations">;

/**
 * Production: registers the service worker (SRD 5.6), exactly as before.
 * Development: never registers it, and removes one left by an earlier dev visit. The worker serves
 * /_next/static/ cache-first, which is right for production's content-hashed files but kept stale
 * CSS in `next dev`, where file names don't change when their content does.
 */
export async function syncServiceWorker(nodeEnv: string | undefined, host: ServiceWorkerHost): Promise<void> {
  if (nodeEnv === "development") {
    const registrations = await host.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
    return;
  }
  await host.register("/sw.js", { scope: "/" });
}

/** Runs syncServiceWorker once per page load. Rendered in the root layout. */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    syncServiceWorker(process.env.NODE_ENV, navigator.serviceWorker).catch(() => undefined);
  }, []);
  return null;
}

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

let deferredPrompt: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as InstallEvent;
    listeners.forEach((listener) => listener());
  });
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const isStandalone = () => typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && (navigator as { standalone?: boolean }).standalone === true));
const isIos = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);

/** "Install the app": the browser's own prompt where it exists, instructions on iPhone. */
export function InstallAppButton() {
  const canPrompt = useSyncExternalStore(subscribe, () => deferredPrompt !== null, () => false);
  const installed = useSyncExternalStore(() => () => undefined, isStandalone, () => false);
  const ios = useSyncExternalStore(() => () => undefined, isIos, () => false);
  if (installed) return <p className="text-sm">The app is installed on this device.</p>;
  if (canPrompt)
    return (
      <Button
        type="button"
        onClick={async () => {
          const prompt = deferredPrompt;
          if (!prompt) return;
          await prompt.prompt();
          await prompt.userChoice;
          deferredPrompt = null;
          listeners.forEach((listener) => listener());
        }}
      >
        Install the app
      </Button>
    );
  if (ios) return <p className="text-sm">On iPhone or iPad: tap the Share button in Safari, then &quot;Add to Home Screen&quot;.</p>;
  return <p className="text-sm text-ink-muted">To install, use your browser&apos;s menu and choose &quot;Install app&quot; or &quot;Add to Home screen&quot;.</p>;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** NOTIF-02: turn phone or browser notifications on or off for this device. */
export function PushToggle({ publicKey }: { publicKey: string | null }) {
  const supported = useSyncExternalStore(() => () => undefined, pushSupported, () => false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    void navigator.serviceWorker.ready.then((registration) => registration.pushManager.getSubscription()).then((existing) => {
      if (!cancelled) setEnabled(Boolean(existing));
    });
    return () => {
      cancelled = true;
    };
  }, [supported]);

  if (!publicKey) return <p className="text-sm text-ink-muted">Phone notifications aren&apos;t switched on for this site yet.</p>;
  if (!supported) return <p className="text-sm text-ink-muted">This browser can&apos;t show notifications. On iPhone, install the app first (iOS 16.4 or later).</p>;

  async function turnOn() {
    setBusy(true);
    setMessage(null);
    try {
      if ((await Notification.requestPermission()) !== "granted") {
        setMessage({ tone: "error", text: "Notifications are blocked. Allow them in your browser's site settings." });
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey!) });
      const json = subscription.toJSON();
      const result = await subscribePush({ endpoint: subscription.endpoint, keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" }, userAgent: navigator.userAgent.slice(0, 300) });
      if (!result.ok) {
        await subscription.unsubscribe();
        setMessage({ tone: "error", text: result.error.message });
        return;
      }
      setEnabled(true);
      setMessage({ tone: "success", text: "Notifications are on for this device. Non-urgent ones wait until 8:00 if they arrive at night." });
    } catch {
      setMessage({ tone: "error", text: "Couldn't turn on notifications on this device." });
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      await unsubscribePush({ endpoint: subscription.endpoint });
      await subscription.unsubscribe();
    }
    setEnabled(false);
    setBusy(false);
    setMessage({ tone: "success", text: "Notifications are off for this device." });
  }

  return (
    <div className="flex flex-col gap-2">
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      <div>
        {enabled ? (
          <Button type="button" variant="secondary" disabled={busy} onClick={() => void turnOff()}>
            Turn off notifications on this device
          </Button>
        ) : (
          <Button type="button" disabled={busy || enabled === null} onClick={() => void turnOn()}>
            Turn on notifications on this device
          </Button>
        )}
      </div>
    </div>
  );
}
