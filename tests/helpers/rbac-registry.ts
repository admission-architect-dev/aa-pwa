import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { guardedName } from "@/lib/access/guard";

/** Every Server Action file (actions.ts) and every Route Handler (route.ts inside app/) under src. */
export function findEntryPointFiles(srcDir: string): string[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return walk(path);
      const rel = relative(srcDir, path).split(sep).join("/");
      const isAction = /(^|\/)actions\.ts$/.test(rel);
      const isRoute = rel.startsWith("app/") && /\/route\.ts$/.test(rel);
      return isAction || isRoute ? [path] : [];
    });
  return walk(srcDir);
}

/** Names of exported functions that were not created by defineAction/defineRoute. */
export function unguardedExports(moduleExports: Record<string, unknown>): string[] {
  return Object.entries(moduleExports)
    .filter(([, value]) => typeof value === "function" && guardedName(value) === null)
    .map(([name]) => name);
}
