/**
 * The real type of an uploaded audio file, from its first bytes (never from
 * its name or the browser's claim). Listening tracks (MOCK) and speaking
 * recordings (SPEAK) use this.
 */
export type AudioType = { mime: string; extension: string };

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

export function detectAudioType(bytes: Uint8Array): AudioType | null {
  if (bytes.length < 12) return null;
  if (ascii(bytes, 0, 3) === "ID3" || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)) return { mime: "audio/mpeg", extension: "mp3" };
  if (ascii(bytes, 4, 4) === "ftyp") return { mime: "audio/mp4", extension: "m4a" };
  if (ascii(bytes, 0, 4) === "OggS") return { mime: "audio/ogg", extension: "ogg" };
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WAVE") return { mime: "audio/wav", extension: "wav" };
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return { mime: "audio/webm", extension: "webm" };
  return null;
}
