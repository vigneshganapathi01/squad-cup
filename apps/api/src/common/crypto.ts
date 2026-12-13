import { createHash, randomBytes, randomUUID } from 'node:crypto';

/** A URL-safe random secret (default 32 bytes = 256 bits). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Only hashes of tokens are stored in the database. */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Team ids keep the current format: "t" + 32 hex characters. */
export function newTeamId(): string {
  return 't' + randomUUID().replace(/-/g, '');
}
