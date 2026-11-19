import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { guardedName } from "@/lib/access/guard";

/** A file whose first statement is the "use server" directive: every export is a Server Action. */
const USE_SERVER_DIRECTIVE = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["']use server["']/;

/**
 * Every Server Action file (any .ts/.tsx starting with "use server", whatever
 * its name) and every Route Handler (route.ts inside app/) under src.
 */
export function findEntryPointFiles(srcDir: string): string[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return walk(path);
      const rel = relative(srcDir, path).split(sep).join("/");
      if (!/\.tsx?$/.test(rel) || /\.test\.tsx?$/.test(rel)) return [];
      const isRoute = rel.startsWith("app/") && /\/route\.ts$/.test(rel);
      const isAction = USE_SERVER_DIRECTIVE.test(readFileSync(path, "utf8"));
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
