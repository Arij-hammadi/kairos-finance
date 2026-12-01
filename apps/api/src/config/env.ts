import { existsSync } from 'node:fs';
import { z } from 'zod';

/**
 * Local development only: load apps/api/.env if it exists.
 * In Docker and CI, variables come from the environment and no file is needed.
 * Variables already set in the environment are never overridden.
 */
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const BaseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Max requests per IP per 15-minute window (all routes). */
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),
  /** Max FAILED login attempts per IP per 15-minute window. */
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
  /** Default session lifetime; the context engine may shorten it (Step 9). */
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(24).default(8),
  /** AES-256-GCM key protecting TOTP secrets at rest. Required: no default on purpose. */
  TOTP_ENCRYPTION_KEY: z.string().refine((value) => Buffer.from(value, 'base64').length === 32, {
    message: 'must be 32 random bytes encoded in base64',
  }),
  /** Name shown in authenticator apps. */
  TOTP_ISSUER: z.string().min(1).default('Kairos'),
  /** Bank (open-banking provider) base URL and the API key Kairos presents to it. */
  MOCK_BANK_URL: z.url().default('http://localhost:4000'),
  MOCK_BANK_API_KEY: z.string().min(32, 'must be at least 32 characters'),
  /** Demo only: accept X-Demo-Ip to simulate a client IP. Forbidden in production. */
  DEMO_MODE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  /** Time zone used when neither the client nor the IP location provides one. */
  DEFAULT_TIMEZONE: z.string().default('Africa/Tunis'),
  /**
   * Internal AI engine (ADR 0017). Without a key the AI is disabled and the rules decide
   * alone; with one, the API calls the engine with a short timeout and falls back to the
   * rules whenever it is slow or unavailable (ADR 0006).
   */
  AI_ENGINE_URL: z.url().default('http://127.0.0.1:8000'),
  AI_ENGINE_API_KEY: z.string().min(32, 'must be at least 32 characters').optional(),
  AI_ENGINE_TIMEOUT_MS: z.coerce.number().int().min(100).max(10_000).default(1500),
  MONGODB_URI: z
    .string()
    .regex(/^mongodb(\+srv)?:\/\/.+/, 'must start with mongodb:// or mongodb+srv://'),
  MONGODB_DB_NAME: z.string().min(1).default('kairos_dev'),
});

/** Cross-variable safety rules. */
const EnvSchema = BaseEnvSchema.refine(
  (value) => !(value.NODE_ENV === 'production' && value.DEMO_MODE),
  { message: 'DEMO_MODE must never be enabled in production', path: ['DEMO_MODE'] },
);

export type Env = z.infer<typeof EnvSchema>;

function loadEnv(): Env {
  const result = EnvSchema.safeParse(process.env);

  if (!result.success) {
    // Report WHICH variables are invalid, never their VALUES (they may be secrets).
    // console is used here on purpose: the logger depends on this configuration.
    console.error('[config] Invalid environment configuration:');
    for (const issue of result.error.issues) {
      console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
    }
    process.exit(1);
  }

  // Frozen: configuration cannot be modified at runtime.
  return Object.freeze(result.data);
}

export const env = loadEnv();
