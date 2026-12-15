import { readFileSync } from 'node:fs';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  /** Supabase Postgres, through the session pooler (port 5432), as the arena_app role. */
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'DATABASE_URL must start with postgresql://'),
  /** verify = TLS + check the certificate against DB_SSL_CA (default) · require = TLS without the
   *  certificate check (local development only) · off = no TLS (never in production). */
  DB_SSL_MODE: z.enum(['verify', 'require', 'off']).default('verify'),
  /** Path to Supabase's CA certificate (Database settings → SSL Configuration → Download certificate). */
  DB_SSL_CA: z.string().optional(),
  DB_POOL_SIZE: z.coerce.number().int().min(1).max(50).default(10),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  WEB_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  WEB_URL: z.string().url().default('http://localhost:3000'),
  /** Screenshot reading service (ocr-service/). Empty = screenshot upload is switched off. */
  OCR_URL: z
    .string()
    .url()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  /** Shared key the API sends to the OCR service (X-OCR-Key). Required in production when OCR_URL is set. */
  OCR_API_KEY: z.string().optional(),
  /** Where the browser sees the /auth routes. '/auth' when the site calls the API directly; '/api/auth' when the
   *  website forwards /api/* to the API (production on Vercel), so the login cookie keeps working. */
  /** Brevo API key (from Secret Manager). Without it, emails wait in the outbox and are not sent. */
  BREVO_API_KEY: z.string().optional(),
  /** Sender address verified in Brevo, and the name shown to teams. */
  EMAIL_FROM: z.string().email().optional(),
  EMAIL_FROM_NAME: z.string().max(60).default('Justice Arena'),
  /** Meta WhatsApp Cloud API (from Secret Manager): permanent System User token and the Phone number ID.
   *  Without both, WhatsApp messages wait in Admin → WhatsApp for the manual wa.me button. */
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_ID: z
    .string()
    .regex(/^\d{6,30}$/, 'WHATSAPP_PHONE_ID is the long number from Meta → WhatsApp → API Setup')
    .optional(),
  /** Only changed for local tests against a pretend Meta server. */
  WHATSAPP_API_URL: z.string().url().default('https://graph.facebook.com'),
  WHATSAPP_API_VERSION: z
    .string()
    .regex(/^v\d{1,3}\.\d$/)
    .default('v24.0'),
  WHATSAPP_LANG: z
    .string()
    .regex(/^[a-z]{2}(_[A-Z]{2})?$/)
    .default('en'),
  /** New Meta accounts may message 250 different people a day; stay under it. */
  WHATSAPP_DAILY_CAP: z.coerce.number().int().min(1).max(100_000).default(240),
  /** basic = the 3 templates named below · full = one template per message (Admin → WhatsApp), once Meta approved them all. */
  WA_TEMPLATES: z.enum(['basic', 'full']).default('basic'),
  /** Names of the approved templates (WHATSAPP-SETUP.md). */
  WA_TPL_REGISTERED: z
    .string()
    .regex(/^[a-z0-9_]{1,512}$/)
    .default('team_registered'),
  WA_TPL_APPROVED: z
    .string()
    .regex(/^[a-z0-9_]{1,512}$/)
    .default('team_approved'),
  WA_TPL_UPDATE: z
    .string()
    .regex(/^[a-z0-9_]{1,512}$/)
    .default('team_update'),
  COOKIE_PATH: z
    .string()
    .regex(/^\/[a-z/]*$/)
    .default('/auth'),
  /** How many proxies sit in front of the API (1 = Caddy or Cloud Run alone; 2 = Vercel + Cloud Run). */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Reads and checks the environment once. Fails fast with a clear message (values are never printed). */
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${problems}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.DB_SSL_MODE === 'off') {
    throw new Error('Invalid environment: DB_SSL_MODE=off is not allowed in production');
  }
  const d = parsed.data;
  if (d.NODE_ENV === 'production' && d.OCR_URL) {
    if (!d.OCR_URL.startsWith('https://')) throw new Error('Invalid environment: OCR_URL must use https:// in production');
    if ((d.OCR_API_KEY ?? '').length < 32) throw new Error('Invalid environment: OCR_API_KEY (32+ characters) is required in production');
  }
  if (d.NODE_ENV === 'production' && !d.WHATSAPP_API_URL.startsWith('https://')) {
    throw new Error('Invalid environment: WHATSAPP_API_URL must use https:// in production');
  }
  cached = parsed.data;
  return cached;
}

/** Driver TLS options for the chosen mode. */
export function dbSsl(mode: 'verify' | 'require' | 'off', caPath?: string) {
  if (mode === 'off') return false;
  if (mode === 'require') return { rejectUnauthorized: false };
  return caPath ? { rejectUnauthorized: true, ca: readFileSync(caPath, 'utf8') } : { rejectUnauthorized: true };
}

/**
 * Splits postgresql://user:pass@host:port/db into pg pool options without logging secrets.
 * (Done by hand so an "sslmode" in the address can never switch off the TLS settings above.)
 */
export function pgPoolConfig(url: string, ssl: ReturnType<typeof dbSsl>, max = 10) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 5432),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, '') || 'postgres',
    ssl,
    max,
    application_name: 'justice-arena-api',
  };
}
