/*
 * LAB-05: Python runner for the live lab (ported from the classroom prototype, decision Q37). Runs in a Web Worker so a
 * slow or endless program can't freeze the page; the page stops it after
 * 10 seconds by terminating this worker.
 *
 * Security: this file is served with its own Content-Security-Policy
 * (next.config.ts) that only allows Pyodide from jsDelivr, so student code
 * can't call our API or other sites. Workers have no access to the page,
 * its DOM or its (httpOnly) cookies.
 */
const PYODIDE_VERSION = "v0.29.0";
const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/" + PYODIDE_VERSION + "/full/";
const OUTPUT_LIMIT = 3000;

importScripts(PYODIDE_URL + "pyodide.js");

const pyodideReady = loadPyodide({ indexURL: PYODIDE_URL }).then((pyodide) => {
  pyodide.setStdin({
    stdin: () => {
      throw new Error("input() isn't available in the live lab yet.");
    },
  });
  self.postMessage({ type: "ready" });
  return pyodide;
});

self.onmessage = async (event) => {
  const data = event.data;
  if (!data || typeof data.runId !== "string" || typeof data.code !== "string") return;

  let output = "";
  let truncated = false;
  const write = (line) => {
    if (output.length >= OUTPUT_LIMIT) {
      truncated = true;
      return;
    }
    output += line + "\n";
  };

  let status = "ok";
  try {
    const pyodide = await pyodideReady;
    pyodide.setStdout({ batched: write });
    pyodide.setStderr({ batched: write });
    // A fresh namespace for every run, so one run can't leak variables into the next.
    const namespace = pyodide.globals.get("dict")();
    try {
      await pyodide.runPythonAsync(data.code, { globals: namespace });
    } finally {
      namespace.destroy();
    }
  } catch (error) {
    status = "error";
    const message = error && error.message ? String(error.message) : String(error);
    // Show only the Python part of the traceback, not Pyodide's internals.
    const marker = message.indexOf('File "<exec>"');
    write(marker >= 0 ? "Traceback (most recent call last):\n  " + message.slice(marker) : message);
  }
  if (truncated) output = output.slice(0, OUTPUT_LIMIT) + "\n… output cut off";
  self.postMessage({ type: "result", runId: data.runId, status: status, text: output });
};
