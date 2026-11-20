import { createSign, generateKeyPairSync, type KeyObject } from "node:crypto";

/** The claims Google puts in an ID token (the ones our code reads). */
export type GoogleClaims = {
  iss: string;
  aud: string;
  sub: string;
  email: string;
  email_verified: boolean;
  name: string;
  picture?: string;
  hd?: string;
  iat: number;
  exp: number;
};

const KEY_ID = "fake-google-key-1";

const base64url = (value: Buffer | string) => Buffer.from(value).toString("base64url");

function signJwt(claims: object, privateKey: KeyObject): string {
  const header = base64url(JSON.stringify({ alg: "RS256", kid: KEY_ID, typ: "JWT" }));
  const payload = base64url(JSON.stringify(claims));
  const signature = createSign("RSA-SHA256").update(`${header}.${payload}`).sign(privateKey);
  return `${header}.${payload}.${base64url(signature)}`;
}

/**
 * A stand-in for Google's token and key endpoints, so tests run the real
 * Better Auth code flow and real signature checks without the network.
 * ID tokens use real time (jose checks expiry against the real clock).
 */
export function createFakeGoogle(clientId: string) {
  const google = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const attacker = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const publicJwk = { ...google.publicKey.export({ format: "jwk" }), kid: KEY_ID, alg: "RS256", use: "sig" };
  const queued: string[] = [];

  function idToken(claims: Partial<GoogleClaims> = {}, options: { wrongKey?: boolean } = {}): string {
    const now = Math.floor(Date.now() / 1000);
    const full: GoogleClaims = {
      iss: "https://accounts.google.com",
      aud: clientId,
      sub: "100000000000000000001",
      email: "ada@gmail.com",
      email_verified: true,
      name: "Ada Lovelace",
      iat: now,
      exp: now + 3600,
      ...claims,
    };
    return signJwt(full, options.wrongKey ? attacker.privateKey : google.privateKey);
  }

  const fetch: typeof globalThis.fetch = async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith("https://www.googleapis.com/oauth2/v3/certs")) return Response.json({ keys: [publicJwk] });
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      const token = queued.shift();
      if (!token) return Response.json({ error: "invalid_grant" }, { status: 400 });
      return Response.json({ access_token: "fake-access-token", id_token: token, token_type: "Bearer", expires_in: 3600, scope: "openid email profile" });
    }
    return new Response("not found", { status: 404 });
  };

  return {
    idToken,
    /** The ID token Google's token endpoint returns for the next code exchange. */
    queueIdToken: (token: string) => void queued.push(token),
    /** Drops tokens no code exchange used (a callback that failed earlier), so tests don't leak into each other. */
    reset: () => void (queued.length = 0),
    fetch,
  };
}
