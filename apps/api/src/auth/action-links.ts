import { randomToken, sha256 } from '../common/crypto';
import type { Tx } from '../prisma/prisma.service';
import { env } from '../config/env';

export const SET_PASSWORD_DAYS = 7;
export const RESET_PASSWORD_HOURS = 2;

/**
 * Creates a one-time link (only its hash is stored). The token sits in the URL fragment (#),
 * so it is never sent to servers or written to access logs.
 */
export async function createPasswordLink(
  tx: Tx,
  kind: 'SET_PASSWORD' | 'RESET_PASSWORD',
  owner: { teamId?: string; userId?: string; managerId?: string },
  ms?: number,
) {
  const raw = randomToken();
  const ttl = ms ?? (kind === 'SET_PASSWORD' ? SET_PASSWORD_DAYS * 86_400_000 : RESET_PASSWORD_HOURS * 3_600_000);
  const row = await tx.actionToken.create({
    data: {
      kind,
      tokenHash: sha256(raw),
      teamId: owner.teamId ?? null,
      userId: owner.userId ?? null,
      managerId: owner.managerId ?? null,
      expiresAt: new Date(Date.now() + ttl),
    },
  });
  return { id: row.id, token: raw, url: `${env().WEB_URL}/set-password#token=${raw}`, expiresAt: row.expiresAt };
}
