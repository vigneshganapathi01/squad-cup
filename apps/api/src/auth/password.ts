import * as argon2 from 'argon2';

/** argon2id with OWASP-recommended settings (19 MiB, 2 passes). */
const OPTIONS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const MIN_PASSWORD = 10;
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

export function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, OPTIONS);
}

export async function verifyPassword(hash: string | null | undefined, plain: string): Promise<boolean> {
  if (!hash) {
    // Spend similar time when there is no account, so timing doesn't reveal who exists.
    await argon2.hash(plain, OPTIONS);
    return false;
  }
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}

/** After a failed login: the new counter and, from the 5th failure, a 15-minute lock. */
export function afterFailedLogin(failed: number, now = new Date()) {
  const next = failed + 1;
  return {
    failedLogins: next,
    lockedUntil: next >= MAX_FAILED_LOGINS ? new Date(now.getTime() + LOCK_MINUTES * 60_000) : null,
  };
}

export function isLocked(lockedUntil: Date | null | undefined, now = new Date()) {
  return !!lockedUntil && lockedUntil.getTime() > now.getTime();
}
