import { createHash, randomBytes } from 'node:crypto';

/** A random, URL-safe secret with 256 bits of entropy (sessions) or 128 bits (invite codes). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Tokens are long random values, so a fast hash is enough: nothing to brute-force. */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
