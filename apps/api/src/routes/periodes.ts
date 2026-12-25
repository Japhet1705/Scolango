import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  creerPeriodeSchema,
  idParamSchema,
  modifierPeriodeSchema,
  verrouillerPeriodeSchema,
} from '@scolango/domain';
import { AppError, badRequest, notFound } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
import { parseOrThrow } from '../lib/validation.js';

const querySchema = z.object({
  anneeScolaireId: z.string().min(1).max(60).optional(),
});

const creationSchema = creerPeriodeSchema.extend({
  anneeScolaireId: z.string().min(1).optional(),
});

const dateIso = (valeur: Date | null): string | null =>
  valeur ? valeur.toISOString().slice(0, 10) : null;

function enDate(valeur: string | null | undefined): Date | null | undefined {
  if (valeur === undefined) return undefined;
  if (valeur === null) return null;
  return new Date(`${valeur}T00:00:00.000Z`);
}

interface PeriodeChargee {
  id: string;
  nom: string;
  type: string;
  ordre: number;
  dateDebut: Date | null;
  dateFin: Date | null;
  dateLimiteSaisie: Date | null;
  dateConseil: Date | null;
  verrouillee: boolean;
  coefficient: number;
  _count: { notes: number };
}

function versPeriode(p: PeriodeChargee) {
  return {
    id: p.id,
    nom: p.nom,
    type: p.type,
    ordre: p.ordre,
    dateDebut: dateIso(p.dateDebut),
    dateFin: dateIso(p.dateFin),
    dateLimiteSaisie: dateIso(p.dateLimiteSaisie),
    dateConseil: dateIso(p.dateConseil),
    verrouillee: p.verrouillee,
    coefficient: p.coefficient,
    nbNotes: p._count.notes,
  };
}

const SELECT_PERIODE = {
  id: true,
  nom: true,
  type: true,
  ordre: true,
  dateDebut: true,
  dateFin: true,
  dateLimiteSaisie: true,
  dateConseil: true,
  verrouillee: true,
  coefficient: true,
  _count: { select: { notes: true } },
} as const;

export async function periodesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [app.requirePermission('notes.lire')] }, async (request) => {
    const auth = request.authUser!;
    const query = parseOrThrow(querySchema, request.query);

    let anneeId = query.anneeScolaireId;
    if (!anneeId) {
      const active = await app.prisma.anneeScolaire.findFirst({
        where: { ecoleId: auth.ecoleId, active: true },
        select: { id: true },
      });
      anneeId = active?.id;
    }
    if (!anneeId) return { data: [], anneeScolaireId: null };

    const periodes = await app.prisma.periode.findMany({
      where: { ecoleId: auth.ecoleId, anneeScolaireId: anneeId },
      orderBy: { ordre: 'asc' },
      select: SELECT_PERIODE,
    });
    return { anneeScolaireId: anneeId, data: periodes.map(versPeriode) };
  });

  app.post('/', { preHandler: [app.requirePermission('notes.verrouiller')] }, async (request, reply) => {
    const auth = request.authUser!;
    const input = parseOrThrow(creationSchema, request.body);

    let anneeId = input.anneeScolaireId;
    if (!anneeId) {
      const active = await app.prisma.anneeScolaire.findFirst({
        where: { ecoleId: auth.ecoleId, active: true },
        select: { id: true },
      });
      anneeId = active?.id;
    }
    if (!anneeId) throw badRequest('ANNEE_INVALIDE', 'Aucune année scolaire active.');
    const annee = await app.prisma.anneeScolaire.findFirst({
      where: { id: anneeId, ecoleId: auth.ecoleId },
      select: { id: true },
    });
    if (!annee) throw badRequest('ANNEE_INVALIDE', 'Année scolaire introuvable.');

    let ordre = input.ordre;
    if (ordre === undefined) {
      const derniere = await app.prisma.periode.findFirst({
        where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id },
        orderBy: { ordre: 'desc' },
        select: { ordre: true },
      });
      ordre = (derniere?.ordre ?? 0) + 1;
      if (ordre > 20) throw badRequest('TROP_DE_PERIODES', 'Cette année scolaire compte déjà 20 périodes.');
    } else {
      const existante = await app.prisma.periode.findFirst({
        where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id, ordre },
        select: { id: true },
      });
      if (existante) {
        throw new AppError(409, 'ORDRE_EXISTANT', `Une période porte déjà le rang ${ordre} pour cette année.`);
      }
    }

    const creee = await app.prisma.periode.create({
      data: {
        ecoleId: auth.ecoleId,
        anneeScolaireId: annee.id,
        nom: input.nom,
        type: input.type,
        ordre,
        dateDebut: enDate(input.dateDebut ?? null) ?? null,
        dateFin: enDate(input.dateFin ?? null) ?? null,
        dateLimiteSaisie: enDate(input.dateLimiteSaisie ?? null) ?? null,
        dateConseil: enDate(input.dateConseil ?? null) ?? null,
        coefficient: input.coefficient ?? 1,
        verrouillee: false,
      },
      select: SELECT_PERIODE,
    });

    await journaliser(app, {
      action: 'periode.creer',
      entite: 'Periode',
      entiteId: creee.id,
      apres: { nom: creee.nom, type: creee.type, ordre: creee.ordre },
      utilisateur: auth,
      ip: request.ip,
    });

    return reply.code(201).send(versPeriode(creee));
  });

  app.patch('/:id', { preHandler: [app.requirePermission('notes.verrouiller')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(modifierPeriodeSchema, request.body);

    const existante = await app.prisma.periode.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, anneeScolaireId: true, ordre: true, nom: true },
    });
    if (!existante) throw notFound('Période introuvable.');

    if (input.ordre !== undefined && input.ordre !== existante.ordre) {
      const conflit = await app.prisma.periode.findFirst({
        where: { ecoleId: auth.ecoleId, anneeScolaireId: existante.anneeScolaireId, ordre: input.ordre, id: { not: id } },
        select: { id: true },
      });
      if (conflit) {
        throw new AppError(409, 'ORDRE_EXISTANT', `Une période porte déjà le rang ${input.ordre} pour cette année.`);
      }
    }

    const donnees: {
      nom?: string;
      type?: 'trimestre' | 'semestre' | 'examen';
      ordre?: number;
      dateDebut?: Date | null;
      dateFin?: Date | null;
      dateLimiteSaisie?: Date | null;
      dateConseil?: Date | null;
      coefficient?: number;
    } = {};
    if (input.nom !== undefined) donnees.nom = input.nom;
    if (input.type !== undefined) donnees.type = input.type;
    if (input.ordre !== undefined) donnees.ordre = input.ordre;
    if (input.dateDebut !== undefined) donnees.dateDebut = enDate(input.dateDebut) ?? null;
    if (input.dateFin !== undefined) donnees.dateFin = enDate(input.dateFin) ?? null;
    if (input.dateLimiteSaisie !== undefined) donnees.dateLimiteSaisie = enDate(input.dateLimiteSaisie) ?? null;
    if (input.dateConseil !== undefined) donnees.dateConseil = enDate(input.dateConseil) ?? null;
    if (input.coefficient !== undefined) donnees.coefficient = input.coefficient;

    const maj = await app.prisma.periode.update({
      where: { id },
      data: donnees,
      select: SELECT_PERIODE,
    });

    await journaliser(app, {
      action: 'periode.modifier',
      entite: 'Periode',
      entiteId: id,
      avant: { nom: existante.nom, ordre: existante.ordre },
      apres: { nom: maj.nom, ordre: maj.ordre },
      utilisateur: auth,
      ip: request.ip,
    });

    return versPeriode(maj);
  });

  app.post('/:id/verrouiller', { preHandler: [app.requirePermission('notes.verrouiller')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(verrouillerPeriodeSchema, request.body);

    const existante = await app.prisma.periode.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, nom: true, verrouillee: true },
    });
    if (!existante) throw notFound('Période introuvable.');

    const maj = await app.prisma.periode.update({
      where: { id },
      data: { verrouillee: input.verrouillee },
      select: SELECT_PERIODE,
    });

    await journaliser(app, {
      action: input.verrouillee ? 'periode.verrouiller' : 'periode.deverrouiller',
      entite: 'Periode',
      entiteId: id,
      avant: { verrouillee: existante.verrouillee },
      apres: { verrouillee: maj.verrouillee, nom: existante.nom },
      utilisateur: auth,
      ip: request.ip,
    });

    return versPeriode(maj);
  });

  app.delete('/:id', { preHandler: [app.requirePermission('notes.verrouiller')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);

    const existante = await app.prisma.periode.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: {
        id: true,
        nom: true,
        _count: { select: { notes: true, appreciations: true } },
      },
    });
    if (!existante) throw notFound('Période introuvable.');

    if (existante._count.notes > 0 || existante._count.appreciations > 0) {
      throw new AppError(
        409,
        'PERIODE_UTILISEE',
        `Cette période compte ${existante._count.notes} note(s) : elle ne peut pas être supprimée.`,
      );
    }

    await app.prisma.periode.delete({ where: { id } });

    await journaliser(app, {
      action: 'periode.supprimer',
      entite: 'Periode',
      entiteId: id,
      avant: { nom: existante.nom },
      utilisateur: auth,
      ip: request.ip,
    });

    return { ok: true };
  });
}
