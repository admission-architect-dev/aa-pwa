import { createECDH, createPrivateKey, hkdfSync, randomBytes, sign, createCipheriv } from "node:crypto";

/**
 * NOTIF-02: Web Push without a third-party package, using Node's crypto:
 * VAPID (RFC 8292) signs who we are; the payload is encrypted for the
 * browser with aes128gcm (RFC 8291), so the push service can't read it.
 */
export const b64u = {
  encode: (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url"),
  decode: (text: string) => new Uint8Array(Buffer.from(text, "base64url")),
};

export type VapidKeys = { publicKey: string; privateKey: string; subject: string };
export type PushTarget = { endpoint: string; p256dh: string; auth: string };

/** A new key pair for VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (scripts/generate-vapid-keys.mjs uses the same). */
export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { publicKey: b64u.encode(ecdh.getPublicKey()), privateKey: b64u.encode(ecdh.getPrivateKey()) };
}

function privateKeyObject(keys: Pick<VapidKeys, "publicKey" | "privateKey">) {
  const publicKey = b64u.decode(keys.publicKey);
  return createPrivateKey({
    key: { kty: "EC", crv: "P-256", d: keys.privateKey, x: b64u.encode(publicKey.subarray(1, 33)), y: b64u.encode(publicKey.subarray(33, 65)) },
    format: "jwk",
  });
}

/** RFC 8292: a signed JWT for the push service's origin, valid for 12 hours. */
export function vapidAuthorization(endpoint: string, keys: VapidKeys, now: Date): string {
  const header = b64u.encode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u.encode(Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now.getTime() / 1000) + 12 * 3600, sub: keys.subject })));
  const signature = sign("sha256", Buffer.from(`${header}.${claims}`), { key: privateKeyObject(keys), dsaEncoding: "ieee-p1363" });
  return `vapid t=${header}.${claims}.${b64u.encode(signature)}, k=${keys.publicKey}`;
}

const hkdf = (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number) => new Uint8Array(hkdfSync("sha256", ikm, salt, info, length));

/** RFC 8291 aes128gcm: one record, with our one-time public key in the header. */
export function encryptPayload(payload: Uint8Array, target: Pick<PushTarget, "p256dh" | "auth">, salt: Uint8Array = randomBytes(16)): Uint8Array {
  const uaPublic = b64u.decode(target.p256dh);
  const authSecret = b64u.decode(target.auth);
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const asPublic = new Uint8Array(ecdh.getPublicKey());
  const shared = new Uint8Array(ecdh.computeSecret(uaPublic));
  const ikm = hkdf(authSecret, shared, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]), 32);
  const key = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
  const cipher = createCipheriv("aes-128-gcm", key, nonce);
  // 0x02 marks the last (only) record; no extra padding.
  const body = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  Buffer.from(salt).copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  return new Uint8Array(Buffer.concat([header, asPublic, body]));
}

/**
 * Only real push services, so a subscription can't make our server call an
 * arbitrary address (SSRF).
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /^web\.push\.apple\.com$/, /(^|\.)push\.apple\.com$/];

export function isPushEndpoint(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const url = new URL(endpoint);
  return url.protocol === "https:" && !url.port && PUSH_HOSTS.some((pattern) => pattern.test(url.hostname));
}

export type PushOutcome = "sent" | "gone" | "retry" | "failed";

/** Sends one message. 404/410 = the subscription has gone (remove it); 429/5xx = try later. */
export async function sendPush(target: PushTarget, message: object, keys: VapidKeys, now: Date, options: { ttlSeconds?: number; urgent?: boolean; fetchImpl?: typeof fetch } = {}): Promise<PushOutcome> {
  if (!isPushEndpoint(target.endpoint)) return "gone";
  const body = encryptPayload(Buffer.from(JSON.stringify(message)), target);
  let response: Response;
  try {
    response = await (options.fetchImpl ?? fetch)(target.endpoint, {
      method: "POST",
      headers: {
        Authorization: vapidAuthorization(target.endpoint, keys, now),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(options.ttlSeconds ?? 24 * 3600),
        Urgency: options.urgent ? "high" : "normal",
      },
      body: Buffer.from(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return "retry";
  }
  if (response.status === 404 || response.status === 410) return "gone";
  if (response.ok) return "sent";
  return response.status === 429 || response.status >= 500 ? "retry" : "failed";
}
