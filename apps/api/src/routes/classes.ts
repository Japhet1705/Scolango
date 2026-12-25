import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Prisma } from '@scolango/db';
import { creerClasseSchema, idParamSchema, modifierClasseSchema } from '@scolango/domain';
import { AppError, badRequest, notFound } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
import { parseOrThrow } from '../lib/validation.js';

const querySchema = z.object({
  anneeScolaireId: z.string().min(1).max(60).optional(),
});

function selectClasse(anneeScolaireId: string) {
  return {
    id: true,
    nom: true,
    capacite: true,
    anneeScolaireId: true,
    anneeScolaire: { select: { id: true, libelle: true } },
    niveau: {
      select: {
        id: true,
        libelle: true,
        ordre: true,
        cycle: { select: { id: true, code: true, libelle: true } },
      },
    },
    serie: { select: { id: true, code: true, libelle: true } },
    profPrincipal: { select: { id: true, nom: true, prenom: true, specialite: true } },
    _count: { select: { inscriptions: { where: { statut: 'actif' as const } } } },
    classeMatieres: {
      orderBy: { ordre: 'asc' as const },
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
          orderBy: { ordre: 'asc' as const },
          select: { id: true, libelle: true, montant: true, dateLimite: true, ordre: true },
        },
      },
    },
  } satisfies Prisma.ClasseSelect;
}

type ClasseChargee = Prisma.ClasseGetPayload<{ select: ReturnType<typeof selectClasse> }>;

function versClasse(c: ClasseChargee) {
  const frais = c.fraisScolaires[0] ?? null;
  return {
    id: c.id,
    nom: c.nom,
    capacite: c.capacite,
    anneeScolaire: c.anneeScolaire,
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
}

interface ReferencesClasse {
  niveauId: string;
  serieId?: string | null;
  profPrincipalId?: string | null;
  matieres: Array<{ matiereId: string; coefficient: number; enseignantId?: string }>;
}

async function verifierReferences(
  app: FastifyInstance,
  ecoleId: string,
  entree: ReferencesClasse,
): Promise<void> {
  const idsEnseignants = [
    ...new Set([
      ...entree.matieres.map((m) => m.enseignantId).filter((v): v is string => Boolean(v)),
      ...(entree.profPrincipalId ? [entree.profPrincipalId] : []),
    ]),
  ];
  const [niveau, serie, matieres, enseignants] = await Promise.all([
    app.prisma.niveau.findFirst({ where: { id: entree.niveauId, ecoleId }, select: { id: true } }),
    entree.serieId
      ? app.prisma.serie.findFirst({
          where: { id: entree.serieId, ecoleId, niveauId: entree.niveauId },
          select: { id: true },
        })
      : Promise.resolve(null),
    app.prisma.matiere.findMany({
      where: { ecoleId, id: { in: entree.matieres.map((m) => m.matiereId) } },
      select: { id: true },
    }),
    idsEnseignants.length > 0
      ? app.prisma.utilisateur.findMany({
          where: { ecoleId, id: { in: idsEnseignants }, role: 'enseignant' },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);

  if (!niveau) throw badRequest('NIVEAU_INVALIDE', 'Niveau introuvable.');
  if (entree.serieId && !serie) {
    throw badRequest('SERIE_INVALIDE', 'La série choisie ne correspond pas au niveau.');
  }
  if (matieres.length !== new Set(entree.matieres.map((m) => m.matiereId)).size) {
    throw badRequest('MATIERE_INVALIDE', 'Une des matières choisies est introuvable.');
  }
  if (enseignants.length !== idsEnseignants.length) {
    throw badRequest('ENSEIGNANT_INVALIDE', 'Un des enseignants choisis est introuvable.');
  }
}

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
      select: selectClasse(anneeScolaireId),
    });

    return { anneeScolaireId, data: classes.map(versClasse) };
  });

  app.get('/:id', { preHandler: [app.requirePermission('classes.lire')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);

    const trouvee = await app.prisma.classe.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, anneeScolaireId: true },
    });
    if (!trouvee) throw notFound('Classe introuvable.');

    const classe = await app.prisma.classe.findUniqueOrThrow({
      where: { id: trouvee.id },
      select: selectClasse(trouvee.anneeScolaireId),
    });
    return versClasse(classe);
  });

  app.post('/', { preHandler: [app.requirePermission('classes.ecrire')] }, async (request, reply) => {
    const auth = request.authUser!;
    const input = parseOrThrow(creerClasseSchema, request.body);

    const annee = await app.prisma.anneeScolaire.findFirst({
      where: { id: input.anneeScolaireId, ecoleId: auth.ecoleId },
      select: { id: true },
    });
    if (!annee) throw badRequest('ANNEE_INVALIDE', 'Année scolaire introuvable.');

    await verifierReferences(app, auth.ecoleId, input);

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
      utilisateur: auth,
      ip: request.ip,
    });

    return reply.code(201).send({ id: creee.id, nom: creee.nom });
  });

  app.patch('/:id', { preHandler: [app.requirePermission('classes.ecrire')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(modifierClasseSchema, request.body);

    const existante = await app.prisma.classe.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: {
        id: true,
        nom: true,
        anneeScolaireId: true,
        classeMatieres: {
          select: {
            id: true,
            matiereId: true,
            matiere: { select: { nom: true } },
            _count: { select: { notes: true } },
          },
        },
      },
    });
    if (!existante) throw notFound('Classe introuvable.');

    await verifierReferences(app, auth.ecoleId, input);

    if (input.nom !== existante.nom) {
      const doublon = await app.prisma.classe.findUnique({
        where: {
          ecoleId_anneeScolaireId_nom: {
            ecoleId: auth.ecoleId,
            anneeScolaireId: existante.anneeScolaireId,
            nom: input.nom,
          },
        },
        select: { id: true },
      });
      if (doublon && doublon.id !== id) {
        throw new AppError(409, 'CLASSE_EXISTANTE', 'Une classe porte déjà ce nom pour cette année.');
      }
    }

    const parMatiere = new Map(existante.classeMatieres.map((cm) => [cm.matiereId, cm]));
    const matieresEntrantes = new Set(input.matieres.map((m) => m.matiereId));
    for (const cm of existante.classeMatieres) {
      if (!matieresEntrantes.has(cm.matiereId) && cm._count.notes > 0) {
        throw new AppError(
          409,
          'MATIERE_AVEC_NOTES',
          `La matière « ${cm.matiere.nom} » a déjà des notes : elle ne peut pas être retirée de la classe.`,
        );
      }
    }

    await app.prisma.$transaction(async (tx) => {
      await tx.classe.update({
        where: { id },
        data: {
          nom: input.nom,
          niveauId: input.niveauId,
          serieId: input.serieId ?? null,
          capacite: input.capacite ?? null,
          profPrincipalId: input.profPrincipalId ?? null,
        },
      });

      const retirees = existante.classeMatieres
        .filter((cm) => !matieresEntrantes.has(cm.matiereId))
        .map((cm) => cm.id);
      if (retirees.length > 0) {
        await tx.classeMatiere.deleteMany({ where: { id: { in: retirees } } });
      }

      for (const [ordre, matiere] of input.matieres.entries()) {
        const actuelle = parMatiere.get(matiere.matiereId);
        if (actuelle) {
          await tx.classeMatiere.update({
            where: { id: actuelle.id },
            data: {
              coefficient: matiere.coefficient,
              enseignantId: matiere.enseignantId ?? null,
              ordre,
            },
          });
        } else {
          await tx.classeMatiere.create({
            data: {
              ecoleId: auth.ecoleId,
              classeId: id,
              matiereId: matiere.matiereId,
              coefficient: matiere.coefficient,
              enseignantId: matiere.enseignantId ?? null,
              ordre,
            },
          });
        }
      }

      if (input.frais !== undefined) {
        const cleFrais = { classeId: id, anneeScolaireId: existante.anneeScolaireId };
        if (input.frais && (input.frais.montantInscription > 0 || input.frais.montantScolarite > 0)) {
          await tx.fraisScolaire.upsert({
            where: { classeId_anneeScolaireId: cleFrais },
            create: {
              ecoleId: auth.ecoleId,
              ...cleFrais,
              montantInscription: input.frais.montantInscription,
              montantScolarite: input.frais.montantScolarite,
            },
            update: {
              montantInscription: input.frais.montantInscription,
              montantScolarite: input.frais.montantScolarite,
            },
          });
        } else {
          await tx.fraisScolaire.deleteMany({ where: cleFrais });
        }
      }
    });

    await journaliser(app, {
      action: 'classe.modifier',
      entite: 'Classe',
      entiteId: id,
      avant: { nom: existante.nom },
      apres: { nom: input.nom, matieres: input.matieres.length },
      utilisateur: auth,
      ip: request.ip,
    });

    const maj = await app.prisma.classe.findUniqueOrThrow({
      where: { id },
      select: selectClasse(existante.anneeScolaireId),
    });
    return versClasse(maj);
  });

  app.delete('/:id', { preHandler: [app.requirePermission('classes.ecrire')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);

    const classe = await app.prisma.classe.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: {
        id: true,
        nom: true,
        anneeScolaireId: true,
        _count: { select: { inscriptions: true } },
      },
    });
    if (!classe) throw notFound('Classe introuvable.');

    if (classe._count.inscriptions > 0) {
      throw new AppError(
        409,
        'CLASSE_UTILISEE',
        `Cette classe compte ${classe._count.inscriptions} inscription(s) : elle ne peut pas être supprimée (les inscriptions restent dans l’historique scolaire).`,
      );
    }

    await app.prisma.$transaction(async (tx) => {
      await tx.fraisScolaire.deleteMany({ where: { classeId: id } });
      await tx.classe.delete({ where: { id } });
    });

    await journaliser(app, {
      action: 'classe.supprimer',
      entite: 'Classe',
      entiteId: id,
      avant: { nom: classe.nom, anneeScolaireId: classe.anneeScolaireId },
      utilisateur: auth,
      ip: request.ip,
    });

    return { ok: true };
  });
}
