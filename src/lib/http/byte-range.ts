/**
 * A media response that supports byte ranges. Safari (iPhone) won't play audio from a
 * server that ignores its Range header, and every browser needs ranges to move to a
 * place in a recording.
 */
export function mediaResponse(file: { bytes: Uint8Array; contentType: string }, headers: Record<string, string>, range: string | null): Response {
  const size = file.bytes.byteLength;
  const common = { ...headers, "Content-Type": file.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes" };
  const whole = () => new Response(Buffer.from(file.bytes), { headers: { ...common, "Content-Length": String(size) } });
  // Only one simple range; anything else gets the whole file, as the HTTP standard allows.
  const match = /^bytes=(\d*)-(\d*)$/.exec(range?.trim() ?? "");
  if (!match || (match[1] === "" && match[2] === "")) return whole();
  const start = match[1] === "" ? Math.max(0, size - Number(match[2])) : Number(match[1]);
  const end = match[1] === "" || match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  if (start >= size || start > end) return new Response(null, { status: 416, headers: { ...common, "Content-Range": `bytes */${size}` } });
  return new Response(Buffer.from(file.bytes.subarray(start, end + 1)), { status: 206, headers: { ...common, "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${size}` } });
}
