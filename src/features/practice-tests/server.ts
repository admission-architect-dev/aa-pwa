import "server-only";

import type { ExamKey } from "@/features/mock-engine/constants/engine.constants";
import { TestFormModel } from "@/features/mock-engine/server/engine.model";
import { studentLabel } from "@/features/mock-engine/server/practice-tests";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { getServerDeps } from "@/lib/server-deps";

/** The free practice test 1 for an exam, when it's published. Public: only its id and the beta label. */
export async function liveFreeTest(exam: ExamKey): Promise<{ id: string; label: string | null } | null> {
  await prepareDatabase(getServerDeps());
  const form = await TestFormModel.findOne({ exam, beta: true, free: true, status: "live" }, { exam: 1, check: 1 }).sort({ updatedAt: -1 }).lean();
  return form ? { id: form._id, label: studentLabel(form) } : null;
}
