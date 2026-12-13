import { argon2, createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(argon2);

// OWASP minimum for argon2id: 19 MiB, 2 passes.
const PARAMS = { parallelism: 1, tagLength: 32, memory: 19456, passes: 2 };

export async function hashPassword(password: string): Promise<string> {
  const nonce = randomBytes(16);
  const key = await derive("argon2id", { ...PARAMS, message: password, nonce });
  return `${nonce.toString("base64url")}.${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [nonce, expected] = stored.split(".");
  if (!nonce || !expected) return false;
  const key = await derive("argon2id", { ...PARAMS, message: password, nonce: Buffer.from(nonce, "base64url") });
  const want = Buffer.from(expected, "base64url");
  return want.length === key.length && timingSafeEqual(want, key);
}

export const newToken = (): string => randomBytes(32).toString("base64url");

/** For high-entropy values only (tokens and generated codes), never for passwords or PINs. */
export const digest = (value: string): string => createHash("sha256").update(value).digest("base64url");

// No 0/O, 1/I/L, so a code can be read aloud and typed.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export const newCode = (length: number): string =>
  Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

/** Grows with each failure after the third, capped at 15 minutes. */
export const lockoutSeconds = (failedCount: number): number =>
  failedCount < 3 ? 0 : Math.min(2 ** (failedCount - 3), 900);
