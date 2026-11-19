import "server-only";

import { type Algorithm, hash, verify } from "@node-rs/argon2";

/**
 * AUTH-01: Argon2id with the OWASP-recommended minimum (19 MiB memory, 2
 * passes, 1 lane). Plugged into Better Auth in place of its default scrypt.
 * `Algorithm.Argon2id` is a const enum (value 2), which isolatedModules can't
 * read at runtime, so the value is written out.
 */
const ARGON2ID = 2 as Algorithm;
const OPTIONS = { algorithm: ARGON2ID, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(data: { hash: string; password: string }): Promise<boolean> {
  // Only our own Argon2id hashes are accepted (a scrypt hash from elsewhere fails closed).
  if (!data.hash.startsWith("$argon2id$")) return false;
  return verify(data.hash, data.password);
}
