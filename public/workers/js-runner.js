/*
 * LAB-05: JavaScript runner for the live lab. Runs in a Web Worker: no page,
 * no DOM, no cookies; this file's Content-Security-Policy (next.config.ts)
 * allows no network calls except the Pyodide CDN, so fetch() to our API or
 * anywhere else is refused. The page terminates the worker after 10 seconds,
 * which stops endless loops.
 */
const OUTPUT_LIMIT = 3000;

self.onmessage = async (event) => {
  const data = event.data;
  if (!data || typeof data.runId !== "string" || typeof data.code !== "string") return;
  let output = "";
  let truncated = false;
  const write = (...parts) => {
    if (output.length >= OUTPUT_LIMIT) {
      truncated = true;
      return;
    }
    output += parts.map((part) => (typeof part === "string" ? part : JSON.stringify(part))).join(" ") + "\n";
  };
  const sandboxConsole = { log: write, info: write, warn: write, error: write };
  let status = "ok";
  try {
    // A fresh function scope per run; `console` is ours, globals like fetch are blocked by the CSP.
    const run = new Function("console", '"use strict";\nreturn (async () => {\n' + data.code + "\n})();");
    await run(sandboxConsole);
  } catch (error) {
    status = "error";
    write(error && error.stack ? String(error.stack).split("\n").slice(0, 3).join("\n") : String(error));
  }
  if (truncated) output = output.slice(0, OUTPUT_LIMIT) + "\n… output cut off";
  self.postMessage({ type: "result", runId: data.runId, status: status, text: output });
};
self.postMessage({ type: "ready" });
