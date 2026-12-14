// Settings for the LOCAL development database (dev/local-db.mjs). Nothing here is secret:
// the local database only listens on 127.0.0.1 and holds test data. Never used in production.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// LOCAL_DB_DIR / LOCAL_DB_PORT let a second, separate test database run next to the usual one.
export const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', process.env.LOCAL_DB_DIR || '.local-db');
export const PORT = Number(process.env.LOCAL_DB_PORT || 55432);

/** Fills in the environment the API and seed need to use the local database. */
export function useLocalDb() {
  mkdirSync(DIR, { recursive: true });
  const secret = (name) => {
    const f = join(DIR, name);
    if (!existsSync(f)) writeFileSync(f, randomBytes(32).toString('hex'), { mode: 0o600 });
    return readFileSync(f, 'utf8').trim();
  };
  process.env.NODE_ENV ??= 'development';
  process.env.DATABASE_URL = `postgresql://arena_app:local@127.0.0.1:${PORT}/postgres`;
  process.env.DB_SSL_MODE = 'off'; // local socket only; refused in production by config/env.ts
  process.env.DB_POOL_SIZE = '1'; // the local server handles one connection at a time
  process.env.JWT_ACCESS_SECRET = secret('jwt-secret');
  process.env.WEB_ORIGINS ??= 'http://localhost:3000,http://127.0.0.1:3000';
  process.env.WEB_URL ??= 'http://localhost:3000';
  process.env.OCR_URL ??= 'http://127.0.0.1:8765';
  // Same file the local OCR service reads (see ocr-service/run-local-for-api.sh).
  process.env.OCR_API_KEY ??= secret('ocr-key');
}
