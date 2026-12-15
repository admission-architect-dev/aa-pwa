"use client";

import type { DailyCall, DailyThemeConfig } from "@daily-co/daily-js";
import clsx from "clsx";
import { ArrowLeft, Mic, MicOff, PhoneOff, Video, VideoOff } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { buttonClassName } from "@/components/ui/button";

import { joinCall } from "../server/actions";

/** Approved mock-up colours (docs/design/README.md tokens). */
const DEEP_NAVY = "#0B2540";
const TILE = "#1D3A57";

/** Daily Prebuilt themed with our tokens: navy video area, navy tiles, gold primary actions. */
const THEME: DailyThemeConfig = {
  colors: {
    accent: "#CFA96E",
    accentText: "#0F3152",
    background: DEEP_NAVY,
    backgroundAccent: TILE,
    baseText: "#FFFFFF",
    border: TILE,
    mainAreaBg: DEEP_NAVY,
    mainAreaBgAccent: TILE,
    mainAreaText: "#FFFFFF",
    supportiveText: "#C9D6E3",
  },
};

type Stage = { kind: "connecting" } | { kind: "prejoin" } | { kind: "joined"; since: number } | { kind: "left" } | { kind: "error"; message: string };

type VideoCallProps = {
  bookingId: string;
  /** "Discovery call with Sara Khan" */
  title: string;
  /** Phone header: the session type only (the next line names the other person). */
  sessionName: string;
  /** Desktop: "Thu 3 Dec · 10:00–10:30 Pakistan time · 30 minutes" */
  detail: string;
  /** Phone: "With Sara Khan · 10:00–10:30" */
  shortDetail: string;
  backHref: string;
  /** "your mentor" or "your student", for the privacy note. */
  otherLabel: string;
  whatsappHref: string;
};

function elapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Green while in the call, with the time since this person joined. */
function LivePill({ stage, now }: { stage: Stage; now: number }) {
  if (stage.kind !== "joined") {
    return <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-neutral-soft px-3 text-[0.8125rem] font-bold whitespace-nowrap text-neutral">Not joined yet</span>;
  }
  return (
    <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-success-soft px-3 text-[0.8125rem] font-bold whitespace-nowrap text-success">
      <span aria-hidden="true" className="size-2 rounded-full bg-success motion-safe:animate-pulse" />
      Live now · <span className="tabular-nums">{elapsed(now - stage.since)}</span>
    </span>
  );
}

/**
 * BOOK-05: the call on our own page. The server gives this person a meeting token for this room
 * (joinCall); Daily Prebuilt runs in its own frame (its pre-join screen first) themed with our
 * tokens. Desktop: inside the portal frame. Phones: the call takes the whole screen.
 */
export function VideoCall({ bookingId, title, sessionName, detail, shortDetail, backHref, otherLabel, whatsappHref }: VideoCallProps) {
  const frameHost = useRef<HTMLDivElement>(null);
  const callRef = useRef<DailyCall | null>(null);
  /** The same call, as state, for the phone controls (refs can't be read while rendering). */
  const [call, setCall] = useState<DailyCall | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: "connecting" });
  const [now, setNow] = useState(() => Date.now());
  const [mic, setMic] = useState(true);
  const [camera, setCamera] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      const result = await joinCall({ bookingId });
      if (cancelled) return;
      if (!result.ok) {
        setStage({ kind: "error", message: result.error.message });
        return;
      }
      const { default: DailyIframe } = await import("@daily-co/daily-js");
      if (cancelled || !frameHost.current) return;
      await DailyIframe.getCallInstance()?.destroy();
      const call = DailyIframe.createFrame(frameHost.current, {
        showLeaveButton: true,
        showFullscreenButton: true,
        theme: THEME,
        iframeStyle: { width: "100%", height: "100%", border: "0", borderRadius: "22px", background: DEEP_NAVY },
      });
      callRef.current = call;
      setCall(call);
      const syncDevices = () => {
        setMic(call.localAudio());
        setCamera(call.localVideo());
      };
      call
        .on("joined-meeting", () => {
          setStage({ kind: "joined", since: Date.now() });
          syncDevices();
        })
        .on("participant-updated", (event) => {
          if (event?.participant.local) syncDevices();
        })
        .on("left-meeting", () => {
          setStage({ kind: "left" });
          void call.destroy();
          callRef.current = null;
          setCall(null);
        })
        .on("error", (event) => setStage({ kind: "error", message: event?.errorMsg === "Meeting has ended" ? "This session has ended." : "The video call stopped. Rejoin to continue." }));
      setStage({ kind: "prejoin" });
      try {
        await call.join({ url: result.data.roomUrl, token: result.data.token });
      } catch {
        if (!cancelled) setStage({ kind: "error", message: "We couldn't connect the video call. Check your connection, then rejoin." });
      }
    }
    void start();
    return () => {
      cancelled = true;
      const call = callRef.current;
      callRef.current = null;
      setCall(null);
      if (call) void call.destroy();
    };
  }, [bookingId, attempt]);

  useEffect(() => {
    if (stage.kind !== "joined") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [stage.kind]);

  const rejoin = useCallback(() => {
    setStage({ kind: "connecting" });
    setAttempt((value) => value + 1);
  }, []);

  if (stage.kind === "left") {
    return (
      <section aria-labelledby="call-ended" className="mx-auto mt-6 max-w-xl rounded-card border border-line bg-surface p-6 text-center sm:p-8">
        <h1 id="call-ended" className="text-[1.75rem] font-extrabold tracking-[-0.02em] text-brand">Session ended</h1>
        <p className="mt-2 text-ink-muted">You&apos;ve left the call. You can rejoin while the session is still open.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link href={backHref} className={buttonClassName()}>Back to booking</Link>
          <button type="button" onClick={rejoin} className={buttonClassName({ variant: "secondary" })}>Rejoin</button>
        </div>
      </section>
    );
  }

  const joined = stage.kind === "joined";

  return (
    <div
      className={clsx(
        // Phones: the call is the whole screen (over the portal's top and tab bars).
        "fixed inset-0 z-50 flex flex-col bg-brand-strong pb-[env(safe-area-inset-bottom)]",
        // Desktop: in the portal frame, filling the rest of the window.
        "lg:static lg:z-auto lg:h-[calc(100dvh-9rem)] lg:min-h-[34rem] lg:bg-transparent lg:pb-0",
      )}
    >
      {/* Phone header */}
      <header className="flex items-center gap-2 px-2 py-2 text-on-brand lg:hidden">
        <Link href={backHref} aria-label="Back to booking" className="inline-flex size-11 shrink-0 items-center justify-center rounded-control hover:bg-white/10">
          <ArrowLeft aria-hidden="true" className="size-6" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base leading-tight font-extrabold">{sessionName}</h1>
          <p className="truncate text-sm text-on-brand-muted">{shortDetail}</p>
        </div>
        <LivePill stage={stage} now={now} />
      </header>

      {/* Desktop header */}
      <div className="hidden lg:block">
        <Link href={backHref} className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-link no-underline hover:underline">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to booking
        </Link>
        <div className="mt-1 mb-5 flex items-end justify-between gap-6">
          <div className="min-w-0">
            <h1 className="text-[2rem] leading-tight font-extrabold tracking-[-0.02em] text-brand">{title}</h1>
            <p className="mt-1 text-ink-muted">{detail}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <LivePill stage={stage} now={now} />
            <span className="inline-flex min-h-8 items-center rounded-full bg-neutral-soft px-3 text-[0.8125rem] font-bold whitespace-nowrap text-neutral">Private · not recorded</span>
          </div>
        </div>
      </div>

      <section aria-label="Video call" className="relative min-h-0 flex-1 overflow-hidden lg:rounded-[22px]" style={{ background: DEEP_NAVY }}>
        <div ref={frameHost} className="absolute inset-0" />
        {stage.kind === "connecting" ? (
          <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-on-brand">
            <span aria-hidden="true" className="size-8 animate-spin rounded-full border-4 border-white/20 border-t-accent" />
            <span>Getting your call ready…</span>
          </div>
        ) : null}
        {stage.kind === "error" ? (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center text-on-brand">
            <p className="max-w-sm text-lg font-bold">{stage.message}</p>
            <button type="button" onClick={rejoin} className={buttonClassName({ variant: "gold" })}>Rejoin</button>
          </div>
        ) : null}
      </section>

      {/* Phone controls, once in the call: large touch targets. */}
      {joined && call ? (
        <div role="toolbar" aria-label="Call controls" className="flex items-center justify-center gap-4 px-4 py-3 lg:hidden">
          <button
            type="button"
            aria-label={mic ? "Turn microphone off" : "Turn microphone on"}
            aria-pressed={!mic}
            onClick={() => call.setLocalAudio(!mic)}
            className={clsx("inline-flex size-14 items-center justify-center rounded-full", mic ? "bg-white/12 text-white" : "bg-white text-brand")}
          >
            {mic ? <Mic aria-hidden="true" className="size-6" /> : <MicOff aria-hidden="true" className="size-6" />}
          </button>
          <button
            type="button"
            aria-label={camera ? "Turn camera off" : "Turn camera on"}
            aria-pressed={!camera}
            onClick={() => call.setLocalVideo(!camera)}
            className={clsx("inline-flex size-14 items-center justify-center rounded-full", camera ? "bg-white/12 text-white" : "bg-white text-brand")}
          >
            {camera ? <Video aria-hidden="true" className="size-6" /> : <VideoOff aria-hidden="true" className="size-6" />}
          </button>
          <button type="button" onClick={() => void call.leave()} className="inline-flex min-h-14 items-center gap-2 rounded-full bg-accent px-6 font-bold text-brand">
            <PhoneOff aria-hidden="true" className="size-5" />
            Leave
          </button>
        </div>
      ) : null}

      <div className="px-4 py-3 text-sm text-on-brand-muted lg:px-0 lg:pt-3 lg:pb-0 lg:text-ink-muted">
        {joined ? null : <p className="font-semibold text-on-brand lg:text-ink">Private to you and {otherLabel}. This call is not recorded.</p>}
        <p className={clsx(joined && "hidden lg:block")}>
          Can&apos;t hear or see? Allow camera and microphone in your browser, then rejoin. Still stuck?{" "}
          <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="font-bold text-accent underline lg:text-link">WhatsApp us</a>
        </p>
      </div>
    </div>
  );
}
