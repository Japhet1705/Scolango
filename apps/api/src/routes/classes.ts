import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { creerClasseSchema } from '@scolango/domain';
import { AppError, badRequest } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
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

  app.post('/', { preHandler: [app.requirePermission('classes.ecrire')] }, async (request, reply) => {
    const auth = request.authUser!;
    const input = parseOrThrow(creerClasseSchema, request.body);

    const [annee, niveau, serie, prof, matieres, enseignants] = await Promise.all([
      app.prisma.anneeScolaire.findFirst({
        where: { id: input.anneeScolaireId, ecoleId: auth.ecoleId },
        select: { id: true },
      }),
      app.prisma.niveau.findFirst({
        where: { id: input.niveauId, ecoleId: auth.ecoleId },
        select: { id: true },
      }),
      input.serieId
        ? app.prisma.serie.findFirst({
            where: { id: input.serieId, ecoleId: auth.ecoleId, niveauId: input.niveauId },
            select: { id: true },
          })
        : Promise.resolve(null),
      input.profPrincipalId
        ? app.prisma.utilisateur.findFirst({
            where: { id: input.profPrincipalId, ecoleId: auth.ecoleId, role: 'enseignant' },
            select: { id: true },
          })
        : Promise.resolve(null),
      app.prisma.matiere.findMany({
        where: { ecoleId: auth.ecoleId, id: { in: input.matieres.map((m) => m.matiereId) } },
        select: { id: true },
      }),
      (async () => {
        const ids = [...new Set(input.matieres.map((m) => m.enseignantId).filter(Boolean))] as string[];
        if (ids.length === 0) return [];
        return app.prisma.utilisateur.findMany({
          where: { ecoleId: auth.ecoleId, id: { in: ids }, role: 'enseignant' },
          select: { id: true },
        });
      })(),
    ]);

    if (!annee) throw badRequest('ANNEE_INVALIDE', 'Année scolaire introuvable.');
    if (!niveau) throw badRequest('NIVEAU_INVALIDE', 'Niveau introuvable.');
    if (input.serieId && !serie) {
      throw badRequest('SERIE_INVALIDE', 'La série choisie ne correspond pas au niveau.');
    }
    if (input.profPrincipalId && !prof) {
      throw badRequest('ENSEIGNANT_INVALIDE', 'Professeur principal introuvable.');
    }
    if (matieres.length !== input.matieres.length) {
      throw badRequest('MATIERE_INVALIDE', 'Une des matières choisies est introuvable.');
    }
    if (enseignants.length !== new Set(input.matieres.map((m) => m.enseignantId).filter(Boolean)).size) {
      throw badRequest('ENSEIGNANT_INVALIDE', 'Un des enseignants choisis est introuvable.');
    }

    const existante = await app.prisma.classe.findUnique({
      where: {
        ecoleId_anneeScolaireId_nom: {
          ecoleId: auth.ecoleId,
          anneeScolaireId: input.anneeScolaireId,
          nom: input.nom,
        },
      },
      select: { id: true },
    });
    if (existante) {
      throw new AppError(409, 'CLASSE_EXISTANTE', 'Une classe porte déjà ce nom pour cette année.');
    }

    const creee = await app.prisma.$transaction(async (tx) => {
      const classe = await tx.classe.create({
        data: {
          ecoleId: auth.ecoleId,
          anneeScolaireId: input.anneeScolaireId,
          niveauId: input.niveauId,
          serieId: input.serieId ?? null,
          nom: input.nom,
          capacite: input.capacite ?? null,
          profPrincipalId: input.profPrincipalId ?? null,
        },
      });
      await tx.classeMatiere.createMany({
        data: input.matieres.map((matiere, ordre) => ({
          ecoleId: auth.ecoleId,
          classeId: classe.id,
          matiereId: matiere.matiereId,
          coefficient: matiere.coefficient,
          enseignantId: matiere.enseignantId ?? null,
          ordre,
        })),
      });
      if (input.frais && (input.frais.montantInscription > 0 || input.frais.montantScolarite > 0)) {
        await tx.fraisScolaire.create({
          data: {
            ecoleId: auth.ecoleId,
            classeId: classe.id,
            anneeScolaireId: input.anneeScolaireId,
            montantInscription: input.frais.montantInscription,
            montantScolarite: input.frais.montantScolarite,
          },
        });
      }
      return classe;
    });

    await journaliser(app, {
      action: 'classe.creer',
      entite: 'Classe',
      entiteId: creee.id,
      apres: { nom: creee.nom, matieres: input.matieres.length },
      utilisateur: {
        id: auth.id,
        nom: auth.nom,
        prenom: auth.prenom,
        role: auth.role,
        ecoleId: auth.ecoleId,
      },
      ip: request.ip,
    });

    return reply.code(201).send({ id: creee.id, nom: creee.nom });
  });
}
