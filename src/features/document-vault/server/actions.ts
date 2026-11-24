"use server";

import { defineAction } from "@/lib/access/define-action";

import { deleteDocumentDefinition, getDownloadLinkDefinition, reviewDocumentDefinition, saveDocumentTypeDefinition, shareDocumentDefinition } from "./documents";

/** DOC-01 to DOC-09. Every action goes through the shared access check (RBAC-01). */
export const getDocumentLink = defineAction(getDownloadLinkDefinition);
export const shareDocument = defineAction(shareDocumentDefinition);
export const deleteDocument = defineAction(deleteDocumentDefinition);
export const reviewDocument = defineAction(reviewDocumentDefinition);
export const saveDocumentType = defineAction(saveDocumentTypeDefinition);
