"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

type BackgroundVideoProps = {
  src: string;
  poster: string;
  /** Names the video in the pause button: "Pause {label}". */
  label?: string;
};

/**
 * Decorative background reel (home hero, destination life band). It never autoplays from markup: it starts
 * from script only when the visitor has not asked for reduced motion, so those visitors
 * just see the poster. A visible button pauses it (WCAG 2.2.2, moving content over 5 s).
 */
export function BackgroundVideo({ src, poster, label = "background video" }: BackgroundVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const query = window.matchMedia(REDUCED_MOTION);
    const sync = () => {
      if (query.matches) {
        video.pause();
      } else {
        video.play().catch(() => setPlaying(false));
      }
    };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  function toggle() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => setPlaying(false));
    } else {
      video.pause();
    }
  }

  return (
    <>
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        muted
        loop
        playsInline
        preload="metadata"
        aria-hidden="true"
        tabIndex={-1}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="absolute inset-0 size-full object-cover"
      />
      <button
        type="button"
        onClick={toggle}
        className="absolute right-4 bottom-4 z-10 inline-flex min-h-11 items-center gap-2 rounded-full bg-black/55 px-4 text-sm font-semibold text-white backdrop-blur-sm hover:bg-black/70 sm:right-6 sm:bottom-6"
      >
        {playing ? <Pause aria-hidden="true" className="size-4" /> : <Play aria-hidden="true" className="size-4" />}
        {playing ? `Pause ${label}` : `Play ${label}`}
      </button>
    </>
  );
}
