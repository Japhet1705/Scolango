import type { FastifyInstance } from 'fastify';

/**
 * Référentiel de l'établissement, pour alimenter les formulaires :
 * niveaux (avec cycle), séries, matières, enseignants actifs, années scolaires.
 */
export async function referentielRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('classes.lire')] }, async (request) => {
    const auth = request.authUser!;
    const [niveaux, series, matieres, enseignants, annees] = await Promise.all([
      app.prisma.niveau.findMany({
        where: { ecoleId: auth.ecoleId },
        orderBy: { ordre: 'asc' },
        select: {
          id: true,
          libelle: true,
          ordre: true,
          cycle: { select: { id: true, code: true, libelle: true } },
        },
      }),
      app.prisma.serie.findMany({
        where: { ecoleId: auth.ecoleId },
        orderBy: { code: 'asc' },
        select: { id: true, code: true, libelle: true, niveauId: true },
      }),
      app.prisma.matiere.findMany({
        where: { ecoleId: auth.ecoleId },
        orderBy: { nom: 'asc' },
        select: { id: true, code: true, nom: true, groupe: true },
      }),
      app.prisma.utilisateur.findMany({
        where: { ecoleId: auth.ecoleId, role: 'enseignant', actif: true },
        orderBy: [{ nom: 'asc' }, { prenom: 'asc' }],
        select: { id: true, nom: true, prenom: true, specialite: true },
      }),
      app.prisma.anneeScolaire.findMany({
        where: { ecoleId: auth.ecoleId },
        orderBy: { dateDebut: 'desc' },
        select: { id: true, libelle: true, active: true },
      }),
    ]);

    return { niveaux, series, matieres, enseignants, annees };
  });
}
