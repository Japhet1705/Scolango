import type { FastifyInstance } from 'fastify';

export async function utilisateursRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('utilisateurs.lire')] }, async (request) => {
    const auth = request.authUser!;
    const utilisateurs = await app.prisma.utilisateur.findMany({
      where: { ecoleId: auth.ecoleId },
      orderBy: [{ role: 'asc' }, { nom: 'asc' }, { prenom: 'asc' }],
      select: {
        id: true,
        email: true,
        nom: true,
        prenom: true,
        role: true,
        telephone: true,
        specialite: true,
        actif: true,
        dernierAccesLe: true,
        createdAt: true,
      },
    });
    return { data: utilisateurs };
  });
}
