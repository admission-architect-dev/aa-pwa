import { MAX_DOCUMENT_BYTES, uploadDocumentDefinition } from "@/features/document-vault/server/documents";
import { defineRoute } from "@/lib/access/define-route";

/** DOC-01: upload one file (body) to a document slot (?type=…&slot=…&name=…). */
export const POST = defineRoute({ ...uploadDocumentDefinition, source: "upload", maxUploadBytes: MAX_DOCUMENT_BYTES });
