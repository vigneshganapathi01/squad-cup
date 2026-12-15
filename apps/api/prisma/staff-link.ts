// Recovery for the site owner when a staff member cannot log in and email is off: prints a one-time link to choose a
// new password (2 hours, works once; using it also ends a 15-minute lock). Only for an existing, active staff login.
// Run it in your own terminal, never share the link. See docs/staff-password.md.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { randomToken, sha256 } from '../src/common/crypto';
import { dbSsl, pgPoolConfig } from '../src/config/env';

async function main() {
  const url = process.env.DATABASE_URL;
  const email = process.env.STAFF_EMAIL?.trim().toLowerCase();
  if (!url) throw new Error('DATABASE_URL is not set');
  if (!email) throw new Error('STAFF_EMAIL is not set');
  const ssl = dbSsl((process.env.DB_SSL_MODE as 'verify' | 'require' | 'off') ?? 'verify', process.env.DB_SSL_CA);
  const prisma = new PrismaClient({ adapter: new PrismaPg(pgPoolConfig(url, ssl, 1), { schema: 'arena' }) });
  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user?.isActive) throw new Error(`No active staff login for ${email}`);
    const raw = randomToken();
    await prisma.actionToken.create({
      data: { kind: 'RESET_PASSWORD', tokenHash: sha256(raw), userId: user.id, expiresAt: new Date(Date.now() + 2 * 3_600_000) },
    });
    await prisma.auditLog.create({ data: { actorType: 'system', action: 'auth.staff_link_made', entity: 'user', entityId: user.id, summary: 'Recovery command' } });
    const web = process.env.WEB_URL ?? 'http://localhost:3000';
    console.log(`\nChoose a new password for ${email} (works once, for 2 hours):\n${web}/set-password#token=${raw}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
