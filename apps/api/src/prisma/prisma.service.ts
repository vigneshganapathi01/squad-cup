import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { dbSsl, env, pgPoolConfig } from '../config/env';

export type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

/**
 * One Prisma client for the app: Supabase Postgres through the pg driver adapter, tables in the "arena"
 * schema. TLS follows DB_SSL_MODE (verify by default).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    const e = env();
    super({
      adapter: new PrismaPg(pgPoolConfig(e.DATABASE_URL, dbSsl(e.DB_SSL_MODE, e.DB_SSL_CA), e.DB_POOL_SIZE), { schema: 'arena' }),
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
