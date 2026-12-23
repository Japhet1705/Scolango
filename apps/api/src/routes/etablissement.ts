import type { FastifyInstance } from 'fastify';

const ECOLE_SELECT = {
  id: true,
  nom: true,
  slug: true,
  adresse: true,
  ville: true,
  pays: true,
  devise: true,
  telephone: true,
  email: true,
} as const;

const ANNEE_SELECT = {
  id: true,
  libelle: true,
  dateDebut: true,
  dateFin: true,
  active: true,
  clotureeLe: true,
} as const;

export async function etablissementRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('etablissement.lire')] }, async (request) => {
    const auth = request.authUser!;
    const [ecole, annees] = await Promise.all([
      app.prisma.ecole.findUniqueOrThrow({ where: { id: auth.ecoleId }, select: ECOLE_SELECT }),
      app.prisma.anneeScolaire.findMany({
        where: { ecoleId: auth.ecoleId },
        orderBy: { dateDebut: 'desc' },
        select: ANNEE_SELECT,
      }),
    ]);
    return { ecole, annees, anneeActive: annees.find((a) => a.active) ?? null };
  });
}

export async function anneesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('etablissement.lire')] }, async (request) => {
    const auth = request.authUser!;
    const annees = await app.prisma.anneeScolaire.findMany({
      where: { ecoleId: auth.ecoleId },
      orderBy: { dateDebut: 'desc' },
      select: ANNEE_SELECT,
    });
    return { data: annees };
  });
}
