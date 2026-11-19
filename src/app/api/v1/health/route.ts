import { z } from "zod";

import { defineRoute } from "@/lib/access/define-route";

/**
 * Uptime check for monitors (SRD 5.7). Public. The shared check opens the
 * database before the handler runs, so reaching the handler means the database
 * is up; an unreachable database returns the standard 503 body instead.
 */
export const GET = defineRoute({
  name: "health",
  access: { kind: "public" },
  source: "none",
  input: z.object({}),
  handler: async () => ({ status: "ok" as const, database: "up" as const }),
});
