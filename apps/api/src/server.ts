import { createPrismaClient } from '@scolango/db';
import { buildApp } from './app.js';
import { env } from './env.js';

const prisma = createPrismaClient(env.DATABASE_URL);
const app = await buildApp({ env, prisma });

async function arreter(signal: string): Promise<void> {
  app.log.info(`Signal ${signal} reçu — arrêt en cours…`);
  try {
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

process.on('SIGINT', () => void arreter('SIGINT'));
process.on('SIGTERM', () => void arreter('SIGTERM'));

try {
  await app.listen({ port: env.PORT, host: '0.0.0.0' });
  app.log.info(`Scolango API prête sur http://localhost:${env.PORT}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
