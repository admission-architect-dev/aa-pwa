import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Encrypts small secrets for storage (RBAC-04 TOTP seeds): AES-256-GCM with a
 * key derived from the app secret, so a database copy alone can't make codes.
 * Format: "v1.<nonce>.<ciphertext>.<tag>" (base64url).
 */
const VERSION = "v1";

function keyFor(appSecret: string): Buffer {
  return Buffer.from(hkdfSync("sha256", appSecret, "admission-architect", "totp-secret-v1", 32));
}

export function sealSecret(plain: Buffer, appSecret: string): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(appSecret), nonce);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return [VERSION, nonce, body, cipher.getAuthTag()].map((part) => (typeof part === "string" ? part : part.toString("base64url"))).join(".");
}

export function openSecret(sealed: string, appSecret: string): Buffer {
  const parts = sealed.split(".");
  const [version, nonce, body, tag] = parts;
  // QA bug #22: empty text seals to an empty body, which is valid; the auth tag still catches tampering.
  if (parts.length !== 4 || version !== VERSION || !nonce || body === undefined || !tag) throw new Error("Unreadable sealed secret");
  const decipher = createDecipheriv("aes-256-gcm", keyFor(appSecret), Buffer.from(nonce, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]);
}
