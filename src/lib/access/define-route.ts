import "server-only";

import { connection } from "next/server";
import type { z } from "zod";

import { AppError, toErrorBody } from "@/lib/errors/app-error";
import { parseCookieHeader } from "@/lib/http/cookie-jar";
import { requestMetaFromHeaders, resolveRequestId } from "@/lib/http/request-meta";
import { getServerDeps, type ServerDeps } from "@/lib/server-deps";

import { deferAfterResponse } from "./defer";
import { prepareDatabase } from "./prepare-database";
import { type GuardDefinition, markGuarded, runGuarded } from "./guard";

/** SRD 5.3: maximum JSON body size 1 MB (file uploads use source "upload" with their own limit). */
const MAX_JSON_BODY_BYTES = 1024 * 1024;

export type RouteDefinition<TSchema extends z.ZodType, TResult> = GuardDefinition<TSchema, TResult> & {
  /**
   * Where the input comes from. "upload" reads the raw body as bytes (one file)
   * into `body`, plus the query string, and needs `maxUploadBytes`; the request
   * must come from our own origin. The handler checks the file's real type.
   */
  source: "query" | "json" | "none" | "upload" | "raw";
  maxUploadBytes?: number;
  successStatus?: number;
  /** For non-JSON answers (e.g. a CSV download). Must include the given headers. */
  toResponse?: (data: TResult, headers: Record<string, string>, request: Request) => Response;
  /**
   * "json" (default) answers with the handler's result as JSON. "response" returns
   * the handler's own Response (redirects), used only by the Google callback
   * (AUTH-04): the one route allowed to pass the auth library's Set-Cookie through.
   */
  respond?: "json" | "response";
  /**
   * With respond "response": where a refused request sends the browser instead of a
   * JSON error (e.g. "/login"), as `?error=invalid_callback_request | rate_limited |
   * internal_server_error`. A person who arrives by navigation never sees raw JSON.
   */
  failureRedirectPath?: string;
};

function failureCode(status: number): string {
  if (status === 400) return "invalid_callback_request";
  if (status === 429) return "rate_limited";
  return "internal_server_error";
}

/**
 * Wraps a Route Handler in the shared access check and the standard error body
 * (SRD 2.3). Only create Route Handlers for real boundary needs (health checks,
 * scheduler jobs, webhooks); UI mutations use Server Actions.
 */
export function defineRoute<TSchema extends z.ZodType, TResult>(
  definition: RouteDefinition<TSchema, TResult>,
): (request: Request) => Promise<Response> {
  const handler = async (request: Request): Promise<Response> => {
    // Guarded routes always run per request: never prerender them at build time.
    await connection();
    let deps: ServerDeps;
    try {
      deps = getServerDeps();
    } catch (error) {
      // Misconfigured server (e.g. production without its secrets): answer with
      // the standard body; the exact problem is in the server log only.
      const requestId = resolveRequestId(request.headers);
      const { status, body } = toErrorBody(error, requestId);
      return Response.json(body, { status, headers: { "X-Request-Id": requestId, "Cache-Control": "no-store" } });
    }
    const meta = requestMetaFromHeaders(request.headers, deps.env.trustProxyHops, deps.env.geoHost);
    const baseHeaders = { "X-Request-Id": meta.requestId, "Cache-Control": "no-store" };
    const redirectPath = definition.respond === "response" ? definition.failureRedirectPath : undefined;
    const failureRedirect = (status: number, extra: Record<string, string> = {}) => {
      const location = `${deps.env.appUrl}${redirectPath}?error=${failureCode(status)}`;
      return new Response(null, { status: 302, headers: { ...baseHeaders, ...extra, Location: location } });
    };

    let rawInput: unknown;
    try {
      rawInput =
        definition.source === "upload"
          ? await readUpload(request, definition.maxUploadBytes ?? 0, deps.env.appUrl)
          : definition.source === "raw"
            ? // Webhooks: the exact bytes, so the signature can be checked before parsing (CLAUDE.md rule 8).
              { rawBody: await readBodyWithLimit(request, MAX_JSON_BODY_BYTES) }
            : await readInput(request, definition.source);
    } catch (error) {
      const { status, body } = toErrorBody(error, meta.requestId);
      if (redirectPath) return failureRedirect(status);
      return Response.json(body, { status, headers: baseHeaders });
    }

    const requestCookies = parseCookieHeader(request.headers.get("cookie"));
    const outcome = await runGuarded(
      definition,
      rawInput,
      {
        headers: request.headers,
        meta,
        prepare: () => prepareDatabase(deps),
        // Route Handlers serve machines (health, jobs, webhooks): they read cookies but never set them.
        cookies: {
          get: (name) => requestCookies.get(name),
          set: () => {
            throw new Error("Route Handlers must not set session cookies");
          },
          delete: () => {
            throw new Error("Route Handlers must not set session cookies");
          },
        },
        defer: deferAfterResponse,
      },
      deps,
    );

    if (outcome.ok) {
      if (definition.toResponse) return definition.toResponse(outcome.data, baseHeaders, request);
      if (definition.respond === "response") {
        if (!(outcome.data instanceof Response)) throw new Error(`${definition.name} must return a Response`);
        const headers = new Headers(outcome.data.headers);
        for (const [name, value] of Object.entries(baseHeaders)) headers.set(name, value);
        return new Response(outcome.data.body, { status: outcome.data.status, headers });
      }
      return Response.json(outcome.data, { status: definition.successStatus ?? 200, headers: baseHeaders });
    }
    const errorHeaders: Record<string, string> = { ...baseHeaders };
    if (outcome.retryAfterSeconds) errorHeaders["Retry-After"] = String(outcome.retryAfterSeconds);
    if (redirectPath) return failureRedirect(outcome.status, outcome.retryAfterSeconds ? { "Retry-After": String(outcome.retryAfterSeconds) } : {});
    return Response.json({ error: outcome.error }, { status: outcome.status, headers: errorHeaders });
  };
  return markGuarded(handler, definition.name);
}

async function readInput(request: Request, source: "query" | "json" | "none" | "upload" | "raw"): Promise<unknown> {
  if (source === "none") return {};
  if (source === "query") return Object.fromEntries(new URL(request.url).searchParams);

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (declaredLength > MAX_JSON_BODY_BYTES) throw new AppError("VALIDATION_FAILED", "The request is too large.");
  const text = await readBodyWithLimit(request, MAX_JSON_BODY_BYTES);
  if (text.length === 0) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    throw new AppError("VALIDATION_FAILED", "The request body is not valid JSON.");
  }
}

/**
 * One uploaded file as raw bytes (DOC, PROF-01, SPEAK). Only same-origin
 * requests: the browser always sends Origin on fetch POSTs, so a missing or
 * foreign Origin is refused (CSRF defence on top of SameSite cookies).
 */
async function readUpload(request: Request, limit: number, appUrl: string): Promise<unknown> {
  if (limit <= 0) throw new Error("Upload routes need maxUploadBytes");
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(appUrl).origin) throw new AppError("FORBIDDEN", "Uploads must come from this site.");
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (declaredLength > limit) throw new AppError("FILE_TOO_LARGE", "The file is too large.");
  const bytes = await readBytesWithLimit(request, limit, "FILE_TOO_LARGE");
  if (bytes.length === 0) throw new AppError("VALIDATION_FAILED", "Choose a file to upload.");
  return { ...Object.fromEntries(new URL(request.url).searchParams), body: bytes };
}

async function readBytesWithLimit(request: Request, limit: number, code: "FILE_TOO_LARGE" | "VALIDATION_FAILED"): Promise<Uint8Array> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new AppError(code, code === "FILE_TOO_LARGE" ? "The file is too large." : "The request is too large.");
    }
    chunks.push(value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

/**
 * Reads the body as text, stopping as soon as it passes `limit` bytes. A chunked
 * request has no Content-Length, so the header check alone can't stop a huge body
 * from being buffered into memory.
 */
async function readBodyWithLimit(request: Request, limit: number): Promise<string> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new AppError("VALIDATION_FAILED", "The request is too large.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
