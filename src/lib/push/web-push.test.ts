import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from "node:crypto";

import { describe, expect, it } from "vitest";

import { b64u, encryptPayload, generateVapidKeys, isPushEndpoint, sendPush, vapidAuthorization } from "./web-push";

/** What a browser does with an aes128gcm push (RFC 8291), to prove our encryption. */
function decryptAsBrowser(body: Uint8Array, uaPrivate: ReturnType<typeof createECDH>, authSecret: Uint8Array): string {
  const salt = body.subarray(0, 16);
  const idLength = body[20]!;
  const asPublic = body.subarray(21, 21 + idLength);
  const ciphertext = body.subarray(21 + idLength);
  const shared = uaPrivate.computeSecret(asPublic);
  const ikm = new Uint8Array(hkdfSync("sha256", shared, authSecret, Buffer.concat([Buffer.from("WebPush: info\0"), uaPrivate.getPublicKey(), asPublic]), 32));
  const key = new Uint8Array(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = new Uint8Array(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const decipher = createDecipheriv("aes-128-gcm", key, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const plain = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);
  expect(plain[plain.length - 1]).toBe(2);
  return plain.subarray(0, plain.length - 1).toString();
}

function browserSubscription() {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  const auth = randomBytes(16);
  return { ua, auth, target: { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: b64u.encode(ua.getPublicKey()), auth: b64u.encode(auth) } };
}

describe("NOTIF-02 web push", () => {
  it("encrypts so that only the subscribed browser can read the message", () => {
    const { ua, auth, target } = browserSubscription();
    const body = encryptPayload(Buffer.from(JSON.stringify({ title: "Session tomorrow" })), target);
    expect(JSON.parse(decryptAsBrowser(body, ua, auth))).toEqual({ title: "Session tomorrow" });
    const stranger = browserSubscription();
    expect(() => decryptAsBrowser(body, stranger.ua, stranger.auth)).toThrow();
  });

  it("signs a VAPID JWT for the push service origin that verifies with our public key", () => {
    const keys = { ...generateVapidKeys(), subject: "mailto:info@theadmissionarchitect.com" };
    const header = vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", keys, new Date("2026-12-01T00:00:00Z"));
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    expect(k).toBe(keys.publicKey);
    const [h, c, s] = jwt!.split(".");
    expect(JSON.parse(Buffer.from(c!, "base64url").toString())).toMatchObject({ aud: "https://fcm.googleapis.com", sub: keys.subject });
    const raw = b64u.decode(keys.publicKey);
    const publicKey = createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u.encode(raw.subarray(1, 33)), y: b64u.encode(raw.subarray(33)) }, format: "jwk" });
    expect(verify("sha256", Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s!, "base64url"))).toBe(true);
  });

  it("only sends to real push services (no SSRF)", () => {
    expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/x")).toBe(true);
    expect(isPushEndpoint("https://web.push.apple.com/x")).toBe(true);
    expect(isPushEndpoint("https://db5p.notify.windows.com/w/?token=x")).toBe(true);
    expect(isPushEndpoint("http://fcm.googleapis.com/x")).toBe(false);
    expect(isPushEndpoint("https://169.254.169.254/latest")).toBe(false);
    expect(isPushEndpoint("https://evil.example/fcm.googleapis.com")).toBe(false);
    expect(isPushEndpoint("https://fcm.googleapis.com:8443/x")).toBe(false);
  });

  it("410 from the push service means the subscription is gone; 5xx means retry", async () => {
    const keys = { ...generateVapidKeys(), subject: "mailto:x@example.com" };
    const { target } = browserSubscription();
    const reply = (status: number) => (async () => new Response(null, { status })) as unknown as typeof fetch;
    expect(await sendPush(target, { title: "x" }, keys, new Date(), { fetchImpl: reply(201) })).toBe("sent");
    expect(await sendPush(target, { title: "x" }, keys, new Date(), { fetchImpl: reply(410) })).toBe("gone");
    expect(await sendPush(target, { title: "x" }, keys, new Date(), { fetchImpl: reply(503) })).toBe("retry");
    expect(await sendPush(target, { title: "x" }, keys, new Date(), { fetchImpl: reply(400) })).toBe("failed");
  });
});
