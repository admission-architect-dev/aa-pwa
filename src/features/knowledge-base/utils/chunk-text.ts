/** About 500-800 tokens with overlap (SRD 4.10). Roughly four characters per token. */
export const CHUNK_MAX_CHARS = 2400;
const CHUNK_OVERLAP_CHARS = 300;
const MAX_CHUNKS = 100;

export type TextChunk = { section: string; text: string };

function splitLong(text: string): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > CHUNK_MAX_CHARS) {
    const lastSpace = rest.lastIndexOf(" ", CHUNK_MAX_CHARS);
    const end = lastSpace > CHUNK_OVERLAP_CHARS ? lastSpace : CHUNK_MAX_CHARS;
    parts.push(rest.slice(0, end).trim());
    // Start the next part on a whole word inside the overlap.
    const from = end - CHUNK_OVERLAP_CHARS;
    const wordStart = rest.indexOf(" ", from);
    const next = wordStart >= from && wordStart < end ? wordStart + 1 : end;
    rest = rest.slice(next).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** Splits Markdown by heading, then by size, so each chunk can be cited on its own. */
export function chunkText(markdown: string): TextChunk[] {
  const sections: { section: string; lines: string[] }[] = [{ section: "Introduction", lines: [] }];
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading?.[1]) sections.push({ section: heading[1], lines: [] });
    else sections.at(-1)?.lines.push(line);
  }
  return sections
    .flatMap(({ section, lines }) => {
      const text = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
      return text ? splitLong(text).map((part) => ({ section, text: part })) : [];
    })
    .slice(0, MAX_CHUNKS);
}
