import { MAX_IMPORT_BYTES } from "@/features/university-finder/constants/catalogue-import.constants";
import { previewCatalogueImportDefinition } from "@/features/university-finder/server/catalogue-import";
import { defineRoute } from "@/lib/access/define-route";

/** Catalogue import: upload the .xlsx (body; ?fileName=) and get the preview. Admin and Super Admin only. */
export const POST = defineRoute({ ...previewCatalogueImportDefinition, source: "upload", maxUploadBytes: MAX_IMPORT_BYTES });
