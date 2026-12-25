import type { FastifyInstance } from 'fastify';
import {
  creerCycleSchema,
  creerNiveauSchema,
  creerSerieSchema,
  idParamSchema,
  modifierCycleSchema,
  modifierNiveauSchema,
  modifierSerieSchema,
} from '@scolango/domain';
import { AppError, badRequest, notFound } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
import { parseOrThrow } from '../lib/validation.js';

const CYCLE_SELECT = { id: true, code: true, libelle: true, ministere: true, dren: true, iep: true } as const;
const NIVEAU_SELECT = {
  id: true,
  libelle: true,
  ordre: true,
  cycleId: true,
  cycle: { select: { id: true, code: true, libelle: true } },
  _count: { select: { classes: true, series: true } },
} as const;
const SERIE_SELECT = {
  id: true,
  code: true,
  libelle: true,
  niveauId: true,
  _count: { select: { classes: true } },
} as const;

function versNiveau(niveau: {
  _count: { classes: number; series: number };
  [cle: string]: unknown;
}) {
  const { _count, ...reste } = niveau;
  return { ...reste, nbClasses: _count.classes, nbSeries: _count.series };
}

function versSerie(serie: { _count: { classes: number }; [cle: string]: unknown }) {
  const { _count, ...reste } = serie;
  return { ...reste, nbClasses: _count.classes };
}

/**
 * Référentiel de l'établissement : consultation (formulaires) et administration
 * des cycles, niveaux et séries (P6.5 — lot 3 / lot 6).
 */
export async function referentielRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('classes.lire')] }, async (request) => {
    const auth = request.authUser!;
    const [cycles, niveaux, series, matieres, enseignants, annees] = await Promise.all([
      app.prisma.cycle.findMany({
        where: { ecoleId: auth.ecoleId },
        orderBy: [{ code: 'asc' }],
        select: { ...CYCLE_SELECT, _count: { select: { niveaux: true } } },
      }),
      app.prisma.niveau.findMany({
        where: { ecoleId: auth.ecoleId },
        orderBy: [{ ordre: 'asc' }, { libelle: 'asc' }],
        select: NIVEAU_SELECT,
      }),
      app.prisma.serie.findMany({
        where: { ecoleId: auth.ecoleId },
        orderBy: { code: 'asc' },
        select: SERIE_SELECT,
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

    return {
      cycles: cycles.map(({ _count, ...reste }) => ({ ...reste, nbNiveaux: _count.niveaux })),
      niveaux: niveaux.map(versNiveau),
      series: series.map(versSerie),
      matieres,
      enseignants,
      annees,
    };
  });

  // ─── Cycles ───────────────────────────────────────────────────────────────

  app.post('/cycles', { preHandler: [app.requirePermission('etablissement.gerer')] }, async (request, reply) => {
    const auth = request.authUser!;
    const input = parseOrThrow(creerCycleSchema, request.body);
    const conflit = await app.prisma.cycle.findFirst({
      where: { ecoleId: auth.ecoleId, code: input.code },
      select: { id: true },
    });
    if (conflit) throw new AppError(409, 'CODE_EXISTANT', `Le code de cycle « ${input.code} » existe déjà.`);

    const cree = await app.prisma.cycle.create({
      data: {
        ecoleId: auth.ecoleId,
        code: input.code,
        libelle: input.libelle,
        ministere: input.ministere ?? null,
        dren: input.dren ?? null,
        iep: input.iep ?? null,
      },
      select: CYCLE_SELECT,
    });
    await journaliser(app, {
      action: 'cycle.creer',
      entite: 'Cycle',
      entiteId: cree.id,
      apres: { code: cree.code, libelle: cree.libelle },
      utilisateur: auth,
      ip: request.ip,
    });
    return reply.code(201).send(cree);
  });

  app.patch('/cycles/:id', { preHandler: [app.requirePermission('etablissement.gerer')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(modifierCycleSchema, request.body);
    const existant = await app.prisma.cycle.findFirst({ where: { id, ecoleId: auth.ecoleId }, select: CYCLE_SELECT });
    if (!existant) throw notFound('Cycle introuvable.');
    if (input.code !== undefined && input.code !== existant.code) {
      const conflit = await app.prisma.cycle.findFirst({
        where: { ecoleId: auth.ecoleId, code: input.code, id: { not: id } },
        select: { id: true },
      });
      if (conflit) throw new AppError(409, 'CODE_EXISTANT', `Le code de cycle « ${input.code} » existe déjà.`);
    }
    const maj = await app.prisma.cycle.update({
      where: { id },
      data: {
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.libelle !== undefined ? { libelle: input.libelle } : {}),
        ...(input.ministere !== undefined ? { ministere: input.ministere } : {}),
        ...(input.dren !== undefined ? { dren: input.dren } : {}),
        ...(input.iep !== undefined ? { iep: input.iep } : {}),
      },
      select: CYCLE_SELECT,
    });
    await journaliser(app, {
      action: 'cycle.modifier',
      entite: 'Cycle',
      entiteId: id,
      avant: { code: existant.code, libelle: existant.libelle },
      apres: { code: maj.code, libelle: maj.libelle },
      utilisateur: auth,
      ip: request.ip,
    });
    return maj;
  });

  app.delete('/cycles/:id', { preHandler: [app.requirePermission('etablissement.gerer')] }, async (request, reply) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const existant = await app.prisma.cycle.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, code: true, libelle: true, _count: { select: { niveaux: true } } },
    });
    if (!existant) throw notFound('Cycle introuvable.');
    if (existant._count.niveaux > 0) {
      throw new AppError(409, 'CYCLE_UTILISE', 'Ce cycle contient des niveaux : supprimez-les ou déplacez-les d’abord.');
    }
    await app.prisma.cycle.delete({ where: { id } });
    await journaliser(app, {
      action: 'cycle.supprimer',
      entite: 'Cycle',
      entiteId: id,
      avant: { code: existant.code, libelle: existant.libelle },
      utilisateur: auth,
      ip: request.ip,
    });
    return reply.code(204).send();
  });

  // ─── Niveaux ──────────────────────────────────────────────────────────────

  app.post('/niveaux', { preHandler: [app.requirePermission('etablissement.gerer')] }, async (request, reply) => {
    const auth = request.authUser!;
    const input = parseOrThrow(creerNiveauSchema, request.body);
    const cycle = await app.prisma.cycle.findFirst({ where: { id: input.cycleId, ecoleId: auth.ecoleId }, select: { id: true } });
    if (!cycle) throw badRequest('CYCLE_INVALIDE', 'Le cycle choisi n’appartient pas à l’établissement.');
    const conflit = await app.prisma.niveau.findFirst({
      where: { ecoleId: auth.ecoleId, cycleId: input.cycleId, libelle: input.libelle },
      select: { id: true },
    });
    if (conflit) throw new AppError(409, 'NIVEAU_EXISTANT', `Le niveau « ${input.libelle} » existe déjà dans ce cycle.`);

    let ordre = input.ordre;
    if (ordre === undefined) {
      const dernier = await app.prisma.niveau.findFirst({
        where: { ecoleId: auth.ecoleId },
        orderBy: { ordre: 'desc' },
        select: { ordre: true },
      });
      ordre = (dernier?.ordre ?? 0) + 1;
    }
    const cree = await app.prisma.niveau.create({
      data: { ecoleId: auth.ecoleId, cycleId: input.cycleId, libelle: input.libelle, ordre },
      select: NIVEAU_SELECT,
    });
    await journaliser(app, {
      action: 'niveau.creer',
      entite: 'Niveau',
      entiteId: cree.id,
      apres: { libelle: cree.libelle, ordre: cree.ordre },
      utilisateur: auth,
      ip: request.ip,
    });
    return reply.code(201).send(versNiveau(cree));
  });

  app.patch('/niveaux/:id', { preHandler: [app.requirePermission('etablissement.gerer')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(modifierNiveauSchema, request.body);
    const existant = await app.prisma.niveau.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, libelle: true, ordre: true, cycleId: true },
    });
    if (!existant) throw notFound('Niveau introuvable.');

    const cycleId = input.cycleId ?? existant.cycleId;
    if (input.cycleId !== undefined) {
      const cycle = await app.prisma.cycle.findFirst({ where: { id: input.cycleId, ecoleId: auth.ecoleId }, select: { id: true } });
      if (!cycle) throw badRequest('CYCLE_INVALIDE', 'Le cycle choisi n’appartient pas à l’établissement.');
    }
    const libelle = input.libelle ?? existant.libelle;
    const conflit = await app.prisma.niveau.findFirst({
      where: { ecoleId: auth.ecoleId, cycleId, libelle, id: { not: id } },
      select: { id: true },
    });
    if (conflit) throw new AppError(409, 'NIVEAU_EXISTANT', `Le niveau « ${libelle} » existe déjà dans ce cycle.`);

    const maj = await app.prisma.niveau.update({
      where: { id },
      data: {
        ...(input.libelle !== undefined ? { libelle: input.libelle } : {}),
        ...(input.ordre !== undefined ? { ordre: input.ordre } : {}),
        ...(input.cycleId !== undefined ? { cycleId: input.cycleId } : {}),
      },
      select: NIVEAU_SELECT,
    });
    await journaliser(app, {
      action: 'niveau.modifier',
      entite: 'Niveau',
      entiteId: id,
      avant: { libelle: existant.libelle, ordre: existant.ordre },
      apres: { libelle: maj.libelle, ordre: maj.ordre },
      utilisateur: auth,
      ip: request.ip,
    });
    return versNiveau(maj);
  });

  app.delete('/niveaux/:id', { preHandler: [app.requirePermission('etablissement.gerer')] }, async (request, reply) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const existant = await app.prisma.niveau.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, libelle: true, _count: { select: { classes: true, series: true } } },
    });
    if (!existant) throw notFound('Niveau introuvable.');
    if (existant._count.classes > 0 || existant._count.series > 0) {
      throw new AppError(
        409,
        'NIVEAU_UTILISE',
        'Ce niveau est utilisé par des classes ou des séries : supprimez-les ou déplacez-les d’abord.',
      );
    }
    await app.prisma.niveau.delete({ where: { id } });
    await journaliser(app, {
      action: 'niveau.supprimer',
      entite: 'Niveau',
      entiteId: id,
      avant: { libelle: existant.libelle },
      utilisateur: auth,
      ip: request.ip,
    });
    return reply.code(204).send();
  });

  // ─── Séries ───────────────────────────────────────────────────────────────

  app.post('/series', { preHandler: [app.requirePermission('etablissement.gerer')] }, async (request, reply) => {
    const auth = request.authUser!;
    const input = parseOrThrow(creerSerieSchema, request.body);
    const niveau = await app.prisma.niveau.findFirst({ where: { id: input.niveauId, ecoleId: auth.ecoleId }, select: { id: true } });
    if (!niveau) throw badRequest('NIVEAU_INVALIDE', 'Le niveau choisi n’appartient pas à l’établissement.');
    const conflit = await app.prisma.serie.findFirst({
      where: { ecoleId: auth.ecoleId, niveauId: input.niveauId, code: input.code },
      select: { id: true },
    });
    if (conflit) throw new AppError(409, 'SERIE_EXISTANTE', `La série « ${input.code} » existe déjà pour ce niveau.`);

    const cree = await app.prisma.serie.create({
      data: { ecoleId: auth.ecoleId, niveauId: input.niveauId, code: input.code, libelle: input.libelle ?? null },
      select: SERIE_SELECT,
    });
    await journaliser(app, {
      action: 'serie.creer',
      entite: 'Serie',
      entiteId: cree.id,
      apres: { code: cree.code, libelle: cree.libelle },
      utilisateur: auth,
      ip: request.ip,
    });
    return reply.code(201).send(versSerie(cree));
  });

  app.patch('/series/:id', { preHandler: [app.requirePermission('etablissement.gerer')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(modifierSerieSchema, request.body);
    const existant = await app.prisma.serie.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, code: true, libelle: true, niveauId: true },
    });
    if (!existant) throw notFound('Série introuvable.');

    const niveauId = input.niveauId ?? existant.niveauId;
    if (input.niveauId !== undefined) {
      const niveau = await app.prisma.niveau.findFirst({ where: { id: input.niveauId, ecoleId: auth.ecoleId }, select: { id: true } });
      if (!niveau) throw badRequest('NIVEAU_INVALIDE', 'Le niveau choisi n’appartient pas à l’établissement.');
    }
    const code = input.code ?? existant.code;
    const conflit = await app.prisma.serie.findFirst({
      where: { ecoleId: auth.ecoleId, niveauId, code, id: { not: id } },
      select: { id: true },
    });
    if (conflit) throw new AppError(409, 'SERIE_EXISTANTE', `La série « ${code} » existe déjà pour ce niveau.`);

    const maj = await app.prisma.serie.update({
      where: { id },
      data: {
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.libelle !== undefined ? { libelle: input.libelle } : {}),
        ...(input.niveauId !== undefined ? { niveauId: input.niveauId } : {}),
      },
      select: SERIE_SELECT,
    });
    await journaliser(app, {
      action: 'serie.modifier',
      entite: 'Serie',
      entiteId: id,
      avant: { code: existant.code, libelle: existant.libelle },
      apres: { code: maj.code, libelle: maj.libelle },
      utilisateur: auth,
      ip: request.ip,
    });
    return versSerie(maj);
  });

  app.delete('/series/:id', { preHandler: [app.requirePermission('etablissement.gerer')] }, async (request, reply) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const existant = await app.prisma.serie.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, code: true, _count: { select: { classes: true } } },
    });
    if (!existant) throw notFound('Série introuvable.');
    if (existant._count.classes > 0) {
      throw new AppError(409, 'SERIE_UTILISEE', 'Cette série est utilisée par des classes : supprimez-les ou déplacez-les d’abord.');
    }
    await app.prisma.serie.delete({ where: { id } });
    await journaliser(app, {
      action: 'serie.supprimer',
      entite: 'Serie',
      entiteId: id,
      avant: { code: existant.code },
      utilisateur: auth,
      ip: request.ip,
    });
    return reply.code(204).send();
  });
}
