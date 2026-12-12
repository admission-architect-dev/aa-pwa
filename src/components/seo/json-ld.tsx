import { serializeJsonLd } from "@/lib/seo/json-ld";

/** Renders structured data. Build `data` only from what the page visibly shows. */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
