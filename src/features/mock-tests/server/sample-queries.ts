import "server-only";

import { cacheLife } from "next/cache";

import { prepareDatabase } from "@/lib/access/prepare-database";
import { getServerDeps } from "@/lib/server-deps";

import { findLivePublicForm, type PublicForm } from "./sample-reads";

/**
 * The live paper, the same for every visitor and free of answers (MOCK-02).
 * Cached briefly because the content script runs outside the app and can't
 * refresh a tag: an approved form appears within a few minutes.
 */
export async function getLiveSampleForm(): Promise<PublicForm | null> {
  "use cache";
  cacheLife("minutes");
  await prepareDatabase(getServerDeps());
  return findLivePublicForm();
}
