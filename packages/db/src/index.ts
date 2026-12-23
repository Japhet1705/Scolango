/**
 * Client Prisma Scolango.
 *
 * Le client est créé par l'application (injection explicite) plutôt qu'au
 * chargement du module : les tests peuvent fournir leur propre base, et
 * l'application lit la chaîne de connexion depuis sa configuration validée.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

export * from './generated/prisma/client.js';

export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
}
