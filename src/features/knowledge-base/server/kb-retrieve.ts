import "server-only";

import { op } from "@/lib/db/connect";
import type { Clock } from "@/lib/time/clock";

import { type KbChunk, KbChunkModel } from "./kb-chunk.model";

const MAX_CHUNKS = 4;
const MAX_QUERY_CHARS = 400;
const todayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" });

export type RetrievedChunk = Pick<KbChunk, "title" | "href" | "section" | "text"> & { id: string };

/** Replaceable: vector search can take over this signature when the worker exists. */
export type Retriever = (query: string, deps: { clock: Clock }) => Promise<RetrievedChunk[]>;

/** Letters and numbers only, so quotes and minus signs can't act as search operators. */
function plainSearchWords(query: string): string {
  return query.normalize("NFKC").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_CHARS);
}

/** Approved, in-date chunks only (KB-01). A review date still counts on the day itself. */
export const retrieveChunks: Retriever = async (query, deps) => {
  const words = plainSearchWords(query);
  if (!words) return [];
  const today = todayFormat.format(deps.clock.now());
  const rows = await KbChunkModel.find(
    { $text: op({ $search: words }), reviewDate: op({ $gte: today }) },
    { title: 1, href: 1, section: 1, text: 1, score: op({ $meta: "textScore" }) },
  )
    .sort({ score: op({ $meta: "textScore" }) })
    .limit(MAX_CHUNKS)
    .lean();
  return rows.map((row) => ({ id: row._id, title: row.title, href: row.href, section: row.section, text: row.text }));
};
