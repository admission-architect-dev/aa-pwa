import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * Lets plain Node run the app's own TypeScript, so a laptop script can use the same code as the site
 * instead of a copy (R146). Node already strips the types; this only teaches it the app's import
 * paths: "@/…" is src/…, the ".ts" ending may be left out, and "server-only" (a guard for browser
 * bundles) is empty. Use it with: node --import ./scripts/app-imports.mjs scripts/<name>.mts
 */
const SRC = new URL("../src/", import.meta.url);

/** @param {URL} url */
const asTypeScript = (url) => {
  const path = fileURLToPath(url);
  const found = [`${path}.ts`, `${path}/index.ts`].find((candidate) => existsSync(candidate));
  return found ? pathToFileURL(found).href : null;
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export%20{}", format: "module", shortCircuit: true };
    const fromApp = context.parentURL?.startsWith(SRC.href);
    const target = specifier.startsWith("@/") ? new URL(specifier.slice(2), SRC) : fromApp && /^\.\.?\//.test(specifier) ? new URL(specifier, context.parentURL) : null;
    const url = target && asTypeScript(target);
    return url ? { url, format: "module-typescript", shortCircuit: true } : nextResolve(specifier, context);
  },
});
