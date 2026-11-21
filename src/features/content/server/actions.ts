"use server";

import { defineAction } from "@/lib/access/define-action";

import {
  createArticleDefinition,
  listArticleRevisionsDefinition,
  publishArticleDefinition,
  rollbackArticleDefinition,
  saveArticleDefinition,
  unpublishArticleDefinition,
} from "./article-admin";

/** CMS-01 and CMS-03. Every action goes through the shared access check (RBAC-01). */
export const createArticle = defineAction(createArticleDefinition);
export const saveArticle = defineAction(saveArticleDefinition);
export const publishArticle = defineAction(publishArticleDefinition);
export const unpublishArticle = defineAction(unpublishArticleDefinition);
export const rollbackArticle = defineAction(rollbackArticleDefinition);
export const listArticleRevisions = defineAction(listArticleRevisionsDefinition);
