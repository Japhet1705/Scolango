import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { z } from 'zod';

// Charge le .env à la racine du dépôt (même profondeur depuis src/ et dist/).
const here = path.dirname(fileURLToPath(import.meta.url));
config({ path: process.env.SCOL_ENV_FILE ?? path.resolve(here, '../../../.env') });

const booleen = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL est requis.'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET doit contenir au moins 32 caractères.'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  COOKIE_SECURE: booleen.default(false),
  DEMO_MODE: booleen.default(false),
  DEMO_PASSWORD: z.string().min(8).default('Scolango!2026'),
});

export type Env = z.infer<typeof envSchema>;

export function chargerEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Configuration invalide :\n${details}`);
  }
  return parsed.data;
}

export const env: Env = chargerEnv();
