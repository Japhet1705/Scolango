import type { FastifyInstance } from 'fastify';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/health', async (_request, reply) => {
    let db: 'up' | 'down' = 'up';
    try {
      await app.prisma.$queryRaw`SELECT 1`;
    } catch {
      db = 'down';
    }
    return reply.code(db === 'up' ? 200 : 503).send({
      status: db === 'up' ? 'ok' : 'degraded',
      app: 'scolango',
      version: '2.0.0',
      db,
      demoMode: app.config.DEMO_MODE,
      time: new Date().toISOString(),
    });
  });
}
