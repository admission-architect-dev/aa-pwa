import Markdown, { type Components, defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";

import { youtubeVideoId } from "../utils/youtube";

/**
 * The one reviewed renderer for article bodies (SRD 2.4, CMS-01).
 * Safety rules:
 * - Raw HTML in the source is dropped (`skipHtml`), never rendered.
 * - Links may only be http, https, mailto or relative (`safeUrl`).
 * - Images are not allowed until uploads go through the Document Vault rules.
 * - The only embed is YouTube (decision 2026-11-21), and only for a valid video ID,
 *   via the privacy-enhanced youtube-nocookie.com domain.
 * - Markdown # headings render one level lower: the article title is the page's only h1.
 */
function safeUrl(url: string): string {
  // `//host` and `/\host` leave the site while looking like relative links.
  // Markdown has already encoded a backslash as %5C by the time it reaches here.
  if (/^\s*(?:[/\\]|%5c){2}/i.test(url)) return "";
  const cleaned = defaultUrlTransform(url);
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(cleaned)?.[1]?.toLowerCase();
  return !scheme || scheme === "http" || scheme === "https" || scheme === "mailto" ? cleaned : "";
}

function isExternal(href: string | undefined): boolean {
  return Boolean(href && /^https?:\/\//i.test(href));
}

/** True when a paragraph holds just one link (a bare URL on its own line). */
function soleLinkHref(node: unknown): string | undefined {
  if (typeof node !== "object" || node === null || !("children" in node) || !Array.isArray(node.children)) return undefined;
  const meaningful = node.children.filter(
    (child: unknown) => !(typeof child === "object" && child !== null && "type" in child && child.type === "text" && "value" in child && String(child.value).trim() === ""),
  );
  if (meaningful.length !== 1) return undefined;
  const only: unknown = meaningful[0];
  if (typeof only !== "object" || only === null || !("tagName" in only) || only.tagName !== "a") return undefined;
  if (!("properties" in only) || typeof only.properties !== "object" || only.properties === null || !("href" in only.properties)) return undefined;
  const href = only.properties.href;
  if (typeof href !== "string") return undefined;
  // Only a bare URL becomes a video: a link with its own words stays a link.
  if (!("children" in only) || !Array.isArray(only.children) || only.children.length !== 1) return undefined;
  const label: unknown = only.children[0];
  const text = typeof label === "object" && label !== null && "value" in label ? String(label.value) : "";
  return text === href ? href : undefined;
}

const components: Components = {
  h1: ({ children }) => <h2 className="mt-4 text-2xl font-bold tracking-tight">{children}</h2>,
  h2: ({ children }) => <h2 className="mt-4 text-2xl font-bold tracking-tight">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-2 text-xl font-semibold">{children}</h3>,
  h4: ({ children }) => <h4 className="text-lg font-semibold">{children}</h4>,
  h5: ({ children }) => <h4 className="text-lg font-semibold">{children}</h4>,
  h6: ({ children }) => <h4 className="text-lg font-semibold">{children}</h4>,
  p: ({ children, node }) => {
    const videoId = youtubeVideoId(soleLinkHref(node));
    if (videoId) {
      return (
        <span className="block aspect-video w-full overflow-hidden rounded-card bg-canvas">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${videoId}`}
            title="Embedded YouTube video"
            className="size-full"
            loading="lazy"
            allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          />
        </span>
      );
    }
    return <p>{children}</p>;
  },
  a: ({ href, children }) => (
    <a
      href={href}
      className="font-semibold text-brand-strong underline"
      {...(isExternal(href) ? { rel: "noopener noreferrer nofollow", target: "_blank" } : {})}
    >
      {children}
    </a>
  ),
  ul: ({ children }) => <ul className="flex list-disc flex-col gap-2 pl-6">{children}</ul>,
  ol: ({ children }) => <ol className="flex list-decimal flex-col gap-2 pl-6">{children}</ol>,
  blockquote: ({ children }) => <blockquote className="border-l-4 border-brand pl-4 text-ink-muted">{children}</blockquote>,
  code: ({ children }) => <code className="rounded bg-canvas px-1.5 py-0.5 font-mono text-[0.9em]">{children}</code>,
  pre: ({ children }) => <pre className="overflow-x-auto rounded-card bg-canvas p-4 text-sm">{children}</pre>,
  hr: () => <hr className="border-line" />,
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-base">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border-b border-line-strong px-3 py-2 font-semibold">{children}</th>,
  td: ({ children }) => <td className="border-b border-line px-3 py-2">{children}</td>,
};

export function ArticleBody({ markdown }: { markdown: string }) {
  return (
    <div className="flex max-w-prose flex-col gap-5 text-lg leading-relaxed">
      <Markdown remarkPlugins={[remarkGfm]} skipHtml urlTransform={safeUrl} disallowedElements={["img"]} unwrapDisallowed={false} components={components}>
        {markdown}
      </Markdown>
    </div>
  );
}
