import { hash, verify } from '@node-rs/argon2';

/**
 * Argon2id parameters from the OWASP Password Storage Cheat Sheet:
 * 19 MiB of memory, 2 iterations, 1 degree of parallelism.
 * Argon2id is the library default algorithm. Each hash embeds its parameters and a
 * random salt, so these values can be raised later without breaking existing hashes.
 */
const ARGON2_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

/** Computed once, on first use, to equalize timing for unknown accounts. */
let dummyHash: Promise<string> | undefined;

/**
 * Verifies a password against a stored hash.
 * When the account does not exist (storedHash === null), a real verification still runs
 * against a dummy hash so that response time does not reveal whether the email exists.
 */
export async function verifyPassword(
  storedHash: string | null,
  password: string,
): Promise<boolean> {
  if (storedHash === null) {
    dummyHash ??= hash('kairos-timing-equalizer', ARGON2_OPTIONS);
    await verify(await dummyHash, password);
    return false;
  }
  return verify(storedHash, password);
}
