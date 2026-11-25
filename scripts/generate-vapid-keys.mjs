// NOTIF-02: makes a VAPID key pair for Web Push. Run it yourself and paste the
// two lines into .env.local (and the host's settings). Never commit them;
// the private key stays on the server. Uses only Node's built-in crypto.
import { createECDH } from "node:crypto";

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const encode = (bytes) => Buffer.from(bytes).toString("base64url");
console.log(`VAPID_PUBLIC_KEY=${encode(ecdh.getPublicKey())}`);
console.log(`VAPID_PRIVATE_KEY=${encode(ecdh.getPrivateKey())}`);
console.log("VAPID_SUBJECT=mailto:info@theadmissionarchitect.com");
