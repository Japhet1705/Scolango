import { defineConfig } from 'vitest/config';

// En CI, DATABASE_URL pointe vers la base de test ; en local, on utilise
// scolango_test sur le cluster de développement (port 5433).
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgresql://scolango@127.0.0.1:5433/scolango_test?schema=public';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DATABASE_URL,
      JWT_SECRET: 'secret-de-test-scolango-0123456789-abcdefghijklmnopqrstuvwxyz-0123456789',
      ACCESS_TOKEN_TTL_SECONDS: '900',
      REFRESH_TOKEN_TTL_DAYS: '30',
      WEB_ORIGIN: 'http://localhost:5173',
      COOKIE_SECURE: 'false',
      DEMO_MODE: 'true',
      DEMO_PASSWORD: 'Scolango!2026',
    },
  },
});
