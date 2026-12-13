// Prisma CLI config. DATABASE_URL comes from the environment (or apps/api/.env, never committed).
import { defineConfig } from 'prisma/config';

try {
  process.loadEnvFile();
} catch {
  // no .env file: rely on the real environment
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'node dist/prisma/seed.js' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
