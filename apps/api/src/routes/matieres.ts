import type { FastifyInstance } from 'fastify';
import { creerMatiereSchema, idParamSchema, modifierMatiereSchema } from '@scolango/domain';
import { AppError, notFound } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
import { parseOrThrow } from '../lib/validation.js';

const SELECT_MATIERE = {
  id: true,
  code: true,
  nom: true,
  groupe: true,
  _count: { select: { classeMatieres: true, creneaux: true } },
} as const;

interface MatiereChargee {
  id: string;
  code: string;
  nom: string;
  groupe: string | null;
  _count: { classeMatieres: number; creneaux: number };
}

function versMatiere(m: MatiereChargee) {
  return {
    id: m.id,
    code: m.code,
    nom: m.nom,
    groupe: m.groupe,
    utilisations: m._count.classeMatieres + m._count.creneaux,
    classes: m._count.classeMatieres,
  };
}

export async function matieresRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('matieres.lire')] }, async (request) => {
    const auth = request.authUser!;
    const matieres = await app.prisma.matiere.findMany({
      where: { ecoleId: auth.ecoleId },
      orderBy: { nom: 'asc' },
      select: SELECT_MATIERE,
    });
    return { data: matieres.map(versMatiere) };
  });

  app.post('/', { preHandler: [app.requirePermission('matieres.ecrire')] }, async (request, reply) => {
    const auth = request.authUser!;
    const input = parseOrThrow(creerMatiereSchema, request.body);

    const existante = await app.prisma.matiere.findUnique({
      where: { ecoleId_code: { ecoleId: auth.ecoleId, code: input.code } },
      select: { id: true },
    });
    if (existante) {
      throw new AppError(409, 'MATIERE_EXISTANTE', `Le code ${input.code} est déjà utilisé par une matière.`);
    }

    const creee = await app.prisma.matiere.create({
      data: { ecoleId: auth.ecoleId, code: input.code, nom: input.nom, groupe: input.groupe ?? null },
      select: SELECT_MATIERE,
    });

    await journaliser(app, {
      action: 'matiere.creer',
      entite: 'Matiere',
      entiteId: creee.id,
      apres: { code: creee.code, nom: creee.nom, groupe: creee.groupe },
      utilisateur: auth,
      ip: request.ip,
    });

    return reply.code(201).send(versMatiere(creee));
  });

  app.patch('/:id', { preHandler: [app.requirePermission('matieres.ecrire')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(modifierMatiereSchema, request.body);

    const existante = await app.prisma.matiere.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, code: true, nom: true, groupe: true },
    });
    if (!existante) throw notFound('Matière introuvable.');

    if (input.code && input.code !== existante.code) {
      const doublon = await app.prisma.matiere.findUnique({
        where: { ecoleId_code: { ecoleId: auth.ecoleId, code: input.code } },
        select: { id: true },
      });
      if (doublon) {
        throw new AppError(409, 'MATIERE_EXISTANTE', `Le code ${input.code} est déjà utilisé par une matière.`);
      }
    }

    const donnees: { code?: string; nom?: string; groupe?: string | null } = {};
    if (input.code !== undefined) donnees.code = input.code;
    if (input.nom !== undefined) donnees.nom = input.nom;
    if (input.groupe !== undefined) donnees.groupe = input.groupe;

    const maj = await app.prisma.matiere.update({
      where: { id },
      data: donnees,
      select: SELECT_MATIERE,
    });

    await journaliser(app, {
      action: 'matiere.modifier',
      entite: 'Matiere',
      entiteId: id,
      avant: { code: existante.code, nom: existante.nom, groupe: existante.groupe },
      apres: { code: maj.code, nom: maj.nom, groupe: maj.groupe },
      utilisateur: auth,
      ip: request.ip,
    });

    return versMatiere(maj);
  });

  app.delete('/:id', { preHandler: [app.requirePermission('matieres.ecrire')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);

    const matiere = await app.prisma.matiere.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: SELECT_MATIERE,
    });
    if (!matiere) throw notFound('Matière introuvable.');

    if (matiere._count.classeMatieres > 0 || matiere._count.creneaux > 0) {
      throw new AppError(
        409,
        'MATIERE_UTILISEE',
        `Cette matière est utilisée par ${matiere._count.classeMatieres} classe(s) et ${matiere._count.creneaux} créneau(x) : retirez-la d’abord.`,
      );
    }

    await app.prisma.matiere.delete({ where: { id } });

    await journaliser(app, {
      action: 'matiere.supprimer',
      entite: 'Matiere',
      entiteId: id,
      avant: { code: matiere.code, nom: matiere.nom },
      utilisateur: auth,
      ip: request.ip,
    });

    return { ok: true };
  });
}
