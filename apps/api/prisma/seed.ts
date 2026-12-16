// Seed: games, scoring profile, permissions, default roles, the first super admin and a draft tournament.
// Safe to run more than once. Run: npm run build -w @justice/api && npm run db:seed -w @justice/api
import 'reflect-metadata';
import * as E from '@justice/engine';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { dbSsl, pgPoolConfig } from '../src/config/env';
import { randomToken, sha256 } from '../src/common/crypto';
import { DEFAULT_ROLES, PERMISSIONS } from '../src/auth/permissions';

async function main() {
  try {
    process.loadEnvFile();
  } catch {
    /* use the real environment */
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const prisma = new PrismaClient({
    adapter: new PrismaPg(
      pgPoolConfig(url, dbSsl((process.env.DB_SSL_MODE as 'verify' | 'require' | 'off') ?? 'verify', process.env.DB_SSL_CA), Number(process.env.DB_POOL_SIZE || 2)),
      { schema: 'arena' },
    ),
  });

  try {
    await prisma.game.upsert({
      where: { id: 'free-fire' },
      update: {},
      create: {
        id: 'free-fire',
        name: 'Free Fire',
        teamSize: 4,
        maxSubs: E.MAX_SUBS,
        lobbySize: E.GROUP_SIZE,
        matchType: 'BATTLE_ROYALE',
        uidPattern: '^\\d{8,12}$',
        uidLabel: 'Free Fire UID',
      },
    });

    const standard = await prisma.scoringProfile.findFirst({ where: { gameId: 'free-fire', name: 'Free Fire standard' } });
    const scoring =
      standard ??
      (await prisma.scoringProfile.create({
        data: {
          gameId: 'free-fire',
          name: 'Free Fire standard',
          placementPoints: [...E.PLACEMENT_POINTS],
          pointsPerKill: E.POINTS_PER_KILL,
          tieBreaks: ['points', 'booyahs', 'placePts', 'kills', 'lastMatch'],
        },
      }));

    for (const [id, description] of Object.entries(PERMISSIONS)) {
      await prisma.permission.upsert({ where: { id }, update: { description }, create: { id, description } });
    }
    for (const [id, role] of Object.entries(DEFAULT_ROLES)) {
      await prisma.role.upsert({ where: { id }, update: { name: role.name }, create: { id, name: role.name, isSystem: true } });
      await prisma.rolePermission.deleteMany({ where: { roleId: id } });
      await prisma.rolePermission.createMany({ data: role.permissions.map((permissionId) => ({ roleId: id, permissionId })) });
    }

    await prisma.tournament.upsert({
      where: { slug: 'justice-cup-s2' },
      update: {},
      create: {
        id: 'justice-cup-s2',
        slug: 'justice-cup-s2',
        gameId: 'free-fire',
        name: 'Justice Cup Season 2',
        organiser: 'Don Justice Esports',
        capacity: 252,
        wildcardSlots: 12,
        prizePool: '₹50,000',
        regClosesAt: new Date('2026-12-20T18:00:00+05:30'),
        startsAt: new Date('2026-12-27T18:00:00+05:30'),
        scoringProfileId: scoring.id,
      },
    });

    const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
    if (adminEmail) {
      const user = await prisma.user.upsert({ where: { email: adminEmail }, update: {}, create: { email: adminEmail, name: 'Owner', code: 'AD-0001' } });
      const hasRole = await prisma.userRole.findFirst({ where: { userId: user.id, roleId: 'super_admin', tournamentId: null } });
      if (!hasRole) await prisma.userRole.create({ data: { userId: user.id, roleId: 'super_admin' } });
      if (!user.passwordHash) {
        const raw = randomToken();
        await prisma.actionToken.create({
          data: { kind: 'SET_PASSWORD', tokenHash: sha256(raw), userId: user.id, expiresAt: new Date(Date.now() + 86_400_000) },
        });
        const web = process.env.WEB_URL ?? 'http://localhost:3000';
        // Shown once, only in the owner's own terminal. Valid 24 hours, single use.
        console.log(`\nSet the admin password (one-time link, 24 h):\n${web}/set-password#token=${raw}\n`);
      }
    }
    console.log('Seed done.');
  } finally {
    await prisma.$disconnect();
  }
}

/** Finished when the seed is done (awaited by dev/local-seed.mjs). */
export const seedDone = main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
