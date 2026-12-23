import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parseOrThrow } from '../lib/validation.js';

const querySchema = z.object({
  anneeScolaireId: z.string().min(1).max(60).optional(),
});

export async function classesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('classes.lire')] }, async (request) => {
    const auth = request.authUser!;
    const query = parseOrThrow(querySchema, request.query);

    let anneeScolaireId = query.anneeScolaireId;
    if (!anneeScolaireId) {
      const anneeActive = await app.prisma.anneeScolaire.findFirst({
        where: { ecoleId: auth.ecoleId, active: true },
        select: { id: true },
      });
      anneeScolaireId = anneeActive?.id;
    }
    if (!anneeScolaireId) return { data: [], anneeScolaireId: null };

    const classes = await app.prisma.classe.findMany({
      where: { ecoleId: auth.ecoleId, anneeScolaireId },
      orderBy: [{ niveau: { ordre: 'asc' } }, { nom: 'asc' }],
      select: {
        id: true,
        nom: true,
        capacite: true,
        niveau: { select: { id: true, libelle: true, ordre: true, cycle: { select: { code: true, libelle: true } } } },
        serie: { select: { id: true, code: true, libelle: true } },
        profPrincipal: { select: { id: true, nom: true, prenom: true, specialite: true } },
        _count: { select: { inscriptions: { where: { statut: 'actif' } } } },
        classeMatieres: {
          orderBy: { ordre: 'asc' },
          select: {
            id: true,
            coefficient: true,
            matiere: { select: { id: true, code: true, nom: true, groupe: true } },
            enseignant: { select: { id: true, nom: true, prenom: true } },
          },
        },
        fraisScolaires: {
          where: { anneeScolaireId },
          select: {
            montantInscription: true,
            montantScolarite: true,
            echeances: {
              orderBy: { ordre: 'asc' },
              select: { id: true, libelle: true, montant: true, dateLimite: true, ordre: true },
            },
          },
        },
      },
    });

    return {
      anneeScolaireId,
      data: classes.map((c) => {
        const frais = c.fraisScolaires[0] ?? null;
        return {
          id: c.id,
          nom: c.nom,
          capacite: c.capacite,
          effectif: c._count.inscriptions,
          niveau: c.niveau,
          serie: c.serie,
          profPrincipal: c.profPrincipal,
          matieres: c.classeMatieres.map((cm) => ({
            id: cm.id,
            coefficient: cm.coefficient,
            matiere: cm.matiere,
            enseignant: cm.enseignant,
          })),
          frais: frais
            ? {
                montantInscription: Number(frais.montantInscription),
                montantScolarite: Number(frais.montantScolarite),
                echeances: frais.echeances.map((e) => ({
                  id: e.id,
                  libelle: e.libelle,
                  montant: Number(e.montant),
                  dateLimite: e.dateLimite,
                  ordre: e.ordre,
                })),
              }
            : null,
        };
      }),
    };
  });
}
