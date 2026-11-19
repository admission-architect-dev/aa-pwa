import { z } from "zod";

import { defineRoute } from "@/lib/access/define-route";
import { isDbConnected } from "@/lib/db/connect";

/**
 * Uptime check for monitors (SRD 5.7). Public. The shared check opens the
 * database first, so an unreachable database returns the standard 503 body.
 */
export const GET = defineRoute({
  name: "health",
  access: { kind: "public" },
  source: "none",
  input: z.object({}),
  handler: async () => ({ status: "ok" as const, database: isDbConnected() ? ("up" as const) : ("down" as const) }),
});
