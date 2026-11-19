import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  cursor: z.string().trim().max(512).optional(),
});

export type Page<T> = {
  items: T[];
  nextCursor: string | null;
};

/** Opaque cursor: base64url JSON of the sort key of the last item returned. */
export function encodeCursor(value: Record<string, string>): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export function decodeCursor<TSchema extends z.ZodType>(cursor: string, schema: TSchema): z.output<TSchema> {
  try {
    const raw: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    const parsed = schema.safeParse(raw);
    if (parsed.success) return parsed.data;
  } catch {
    // fall through to the validation error below
  }
  throw new AppError("VALIDATION_FAILED", "The page cursor is not valid.", [
    { field: "cursor", code: "invalid_cursor", message: "Invalid cursor" },
  ]);
}
