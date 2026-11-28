import { existsSync } from 'node:fs';
import { z } from 'zod';

/** Local development only: load apps/mock-bank/.env if it exists. */
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Shared secret that API clients must send in the X-Api-Key header. */
  MOCK_BANK_API_KEY: z.string().min(32, 'must be at least 32 characters'),
  /** Demo-only transaction injection. Disabled unless explicitly enabled. */
  MOCK_BANK_SIMULATION_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  /** Length of the generated transaction history, in days. */
  HISTORY_DAYS: z.coerce.number().int().min(30).max(365).default(180),
});

export type Env = z.infer<typeof EnvSchema>;

function loadEnv(): Env {
  const result = EnvSchema.safeParse(process.env);
  if (!result.success) {
    // Variable names only, never values (they may be secrets).
    console.error('[config] Invalid environment configuration:');
    for (const issue of result.error.issues) {
      console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
    }
    process.exit(1);
  }
  return Object.freeze(result.data);
}

export const env = loadEnv();
