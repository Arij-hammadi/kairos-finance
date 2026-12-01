import { z } from 'zod';
import type { SecurityFeatures } from '@kairos/shared';
import { env } from '../config/env.js';
import { logger } from './logger.js';

/**
 * Client of the internal AI engine (services/ai-engine).
 * The AI is an extra opinion, never a single point of failure: any problem (disabled,
 * timeout, network error, error status, unexpected response) returns null and the caller
 * keeps the rule-based decision.
 */

// Responses from another service are validated, never trusted (OWASP API10).
const loginScoreSchema = z.object({
  model: z.string().max(100),
  modelVersion: z.string().max(100),
  anomalyScore: z.number().min(0).max(1),
  isAnomaly: z.boolean(),
  unusualFeatures: z.array(z.string().max(100)).max(20),
});

export type AiLoginScore = z.infer<typeof loginScoreSchema>;

/** Abstraction used by the services: tests can provide a fake implementation. */
export interface AiClient {
  scoreLogin(features: SecurityFeatures): Promise<AiLoginScore | null>;
}

if (!env.AI_ENGINE_API_KEY) {
  logger.warn({ event: 'ai_disabled' }, 'AI engine disabled (no AI_ENGINE_API_KEY): rules only');
}

async function callAi<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T | null> {
  if (!env.AI_ENGINE_API_KEY) return null;
  try {
    const response = await fetch(new URL(path, env.AI_ENGINE_URL), {
      method: 'POST',
      headers: {
        'X-Api-Key': env.AI_ENGINE_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(env.AI_ENGINE_TIMEOUT_MS),
    });
    if (!response.ok) {
      logger.warn(
        { event: 'ai_unavailable', path, status: response.status },
        'AI engine error, rules only',
      );
      return null;
    }
    const parsed = schema.safeParse(await response.json());
    if (!parsed.success) {
      logger.warn({ event: 'ai_invalid_response', path }, 'unexpected AI response, rules only');
      return null;
    }
    return parsed.data;
  } catch (err) {
    // TimeoutError (too slow) or TypeError (unreachable): the details stay in the logs.
    const reason = err instanceof Error ? err.name : 'unknown';
    logger.warn({ event: 'ai_unavailable', path, reason }, 'AI engine unreachable, rules only');
    return null;
  }
}

/** HTTP implementation used by the application. */
export const httpAiClient: AiClient = {
  scoreLogin: (features) => callAi('/v1/score/login', features, loginScoreSchema),
};
