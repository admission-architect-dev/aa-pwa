import "server-only";

import type { ClientSession } from "mongoose";

import { ARTICLE_TYPE_PATHS, type ArticleType } from "@/features/content/constants/article.constants";
import type { ArticleContent } from "@/features/content/server/article.model";

import { chunkText } from "../utils/chunk-text";
import { KbChunkModel } from "./kb-chunk.model";

type IndexableArticle = { _id: string; type: ArticleType; slug: string; live: ArticleContent | null };

/**
 * CMS-02: makes the assistant's copy match the live article, in the same
 * transaction as publish or unpublish. Only the live copy is ever read, so a
 * draft can't reach the assistant.
 */
export async function syncArticleChunks(article: IndexableArticle, session: ClientSession): Promise<void> {
  await KbChunkModel.deleteMany({ articleId: article._id }, { session });
  const { live } = article;
  if (!live?.useInAssistant || !live.reviewDate) return;
  const shared = { articleId: article._id, title: live.title, href: `${ARTICLE_TYPE_PATHS[article.type]}/${article.slug}`, reviewDate: live.reviewDate };
  const pieces = [...(live.summary ? [{ section: "Summary", text: live.summary }] : []), ...chunkText(live.body)];
  if (pieces.length > 0) await KbChunkModel.insertMany(pieces.map((piece) => ({ ...shared, ...piece })), { session, ordered: true });
}
