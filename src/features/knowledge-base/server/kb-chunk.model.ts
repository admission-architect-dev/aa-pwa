import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

/** A searchable piece of one approved, live article. Rebuilt on every publish (CMS-02). */
export type KbChunk = {
  _id: string;
  articleId: string;
  title: string;
  href: string;
  section: string;
  text: string;
  /** YYYY-MM-DD: after this day the assistant stops using it (KB-01). */
  reviewDate: string;
};

const kbChunkSchema = new Schema<KbChunk>(
  {
    _id: ID_FIELD,
    articleId: { type: String, required: true },
    title: { type: String, required: true },
    href: { type: String, required: true },
    section: { type: String, required: true },
    text: { type: String, required: true },
    reviewDate: { type: String, required: true },
  },
  { collection: "kbChunks", versionKey: false, strict: true },
);
kbChunkSchema.index({ articleId: 1 });
kbChunkSchema.index(
  { title: "text", section: "text", text: "text" },
  { name: "kb_text", weights: { title: 5, section: 3, text: 1 }, default_language: "english", language_override: "kbLanguageUnused" },
);

export const KbChunkModel = defineModel<KbChunk>("KbChunk", kbChunkSchema);
