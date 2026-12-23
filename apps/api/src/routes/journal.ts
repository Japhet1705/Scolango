import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parseOrThrow } from '../lib/validation.js';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export async function journalRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('audit.lire')] }, async (request) => {
    const auth = request.authUser!;
    const { page, pageSize } = parseOrThrow(querySchema, request.query);

    const [total, entrees] = await Promise.all([
      app.prisma.journalAudit.count({ where: { ecoleId: auth.ecoleId } }),
      app.prisma.journalAudit.findMany({
        where: { ecoleId: auth.ecoleId },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          createdAt: true,
          utilisateurNom: true,
          role: true,
          action: true,
          entite: true,
          entiteId: true,
          ip: true,
        },
      }),
    ]);

    return {
      data: entrees,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    };
  });
}
