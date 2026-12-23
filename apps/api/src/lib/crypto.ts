import { createHash, randomBytes } from 'node:crypto';
import { hash, verify, type Options } from '@node-rs/argon2';

// `Algorithm` est une `const enum` ambiante, inaccessible avec `isolatedModules` :
// on reprend la valeur 2 (Argon2id) documentée par @node-rs/argon2.
const ARGON2ID = 2 as unknown as NonNullable<Options['algorithm']>;

/** Paramètres OWASP 2024 pour Argon2id (19 Mio, 2 passes, 1 parallélisme). */
const ARGON_OPTIONS: Options = {
  algorithm: ARGON2ID,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

export async function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON_OPTIONS);
}

export async function verifyPassword(hashed: string, password: string): Promise<boolean> {
  try {
    return await verify(hashed, password, ARGON_OPTIONS);
  } catch {
    return false;
  }
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Jeton de rafraîchissement opaque : 48 octets aléatoires, encodés url-safe. */
export function generateRefreshToken(): string {
  return randomBytes(48).toString('base64url');
}
