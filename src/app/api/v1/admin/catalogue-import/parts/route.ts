import { IMPORT_PART_BYTES } from "@/features/university-finder/constants/catalogue-import.constants";
import { uploadCataloguePartDefinition } from "@/features/university-finder/server/catalogue-import";
import { defineRoute } from "@/lib/access/define-route";

/**
 * Catalogue import: one part of the file (body, at most 3 MB; ?importId=&index=), so no
 * request goes over the hosting body limit (R140). Admin and Super Admin only.
 */
export const POST = defineRoute({ ...uploadCataloguePartDefinition, source: "upload", maxUploadBytes: IMPORT_PART_BYTES });
