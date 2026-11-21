const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * Returns the YouTube video ID for an approved YouTube URL, or null.
 * Only youtube.com/watch?v=, youtube.com/embed/, youtube.com/shorts/ and youtu.be/
 * over https are accepted (SRD CMS: embeds only from approved video domains).
 */
export function youtubeVideoId(href: string | undefined): string | null {
  if (!href) return null;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  let candidate: string | null = null;
  if (host === "youtu.be") {
    candidate = url.pathname.slice(1);
  } else if (host === "www.youtube.com" || host === "youtube.com" || host === "m.youtube.com") {
    if (url.pathname === "/watch") candidate = url.searchParams.get("v");
    else {
      const match = url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)$/);
      candidate = match?.[1] ?? null;
    }
  }
  return candidate && VIDEO_ID.test(candidate) ? candidate : null;
}
