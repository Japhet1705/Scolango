import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Prisma } from '@scolango/db';
import {
  can,
  creerEvenementDisciplineSchema,
  disciplineQuerySchema,
  idParamSchema,
  modifierEvenementDisciplineSchema,
  type TypeEvenementDiscipline,
} from '@scolango/domain';
import { forbidden, notFound } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
import { parseOrThrow } from '../lib/validation.js';

const dateOu = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
const isoDe = (date: Date): string => date.toISOString().slice(0, 10);

type Auth = NonNullable<FastifyRequest['authUser']>;

async function personnelVieScolaire(request: FastifyRequest): Promise<void> {
  const utilisateur = request.authUser;
  if (!utilisateur) throw forbidden();
  if (
    utilisateur.role === 'parent' ||
    utilisateur.role === 'eleve' ||
    !can(utilisateur.role, 'presences.lire')
  ) {
    throw forbidden('Accès réservé au personnel de l’établissement.');
  }
}

const SELECT_EVENEMENT = {
  id: true,
  date: true,
  type: true,
  motif: true,
  sanction: true,
  dureeJours: true,
  createdAt: true,
  saisiParId: true,
  eleve: {
    select: {
      id: true,
      nom: true,
      prenom: true,
      matricule: true,
      inscriptions: {
        where: { anneeScolaire: { active: true } },
        orderBy: { dateEntree: 'desc' },
        take: 1,
        select: { classe: { select: { id: true, nom: true } } },
      },
    },
  },
  saisiPar: { select: { nom: true, prenom: true } },
} satisfies Prisma.EvenementDisciplineSelect;

type EvenementCharge = Prisma.EvenementDisciplineGetPayload<{ select: typeof SELECT_EVENEMENT }>;

function versEvenement(e: EvenementCharge) {
  return {
    id: e.id,
    date: isoDe(e.date),
    type: e.type as TypeEvenementDiscipline,
    motif: e.motif,
    sanction: e.sanction,
    dureeJours: e.dureeJours,
    eleve: {
      id: e.eleve.id,
      nom: e.eleve.nom,
      prenom: e.eleve.prenom,
      matricule: e.eleve.matricule,
      classe: e.eleve.inscriptions[0]?.classe ?? null,
    },
    saisiPar: e.saisiPar ? `${e.saisiPar.prenom} ${e.saisiPar.nom}` : null,
  };
}

/** Un enseignant ne consigne un événement que pour un élève d'une de ses classes. */
async function verifierEnseignant(app: FastifyInstance, auth: Auth, eleveId: string): Promise<void> {
  if (auth.role !== 'enseignant') return;
  const lien = await app.prisma.classeMatiere.findFirst({
    where: {
      ecoleId: auth.ecoleId,
      enseignantId: auth.id,
      classe: {
        inscriptions: {
          some: { eleveId, statut: 'actif', anneeScolaire: { active: true } },
        },
      },
    },
    select: { id: true },
  });
  if (!lien) {
    throw forbidden('Vous ne pouvez consigner un événement que pour un élève d’une de vos classes.');
  }
}

export async function disciplineRoutes(app: FastifyInstance): Promise<void> {
  // ─── Liste paginée des événements ──────────────────────────────────────────
  app.get(
    '/',
    { preHandler: [app.requirePermission('presences.lire'), personnelVieScolaire] },
    async (request) => {
      const auth = request.authUser!;
      const query = parseOrThrow(disciplineQuerySchema, request.query);

      const where: Prisma.EvenementDisciplineWhereInput = {
        ecoleId: auth.ecoleId,
        ...(query.eleveId ? { eleveId: query.eleveId } : {}),
        ...(query.type ? { type: query.type } : {}),
        ...(query.classeId
          ? {
              eleve: {
                inscriptions: {
                  some: {
                    classeId: query.classeId,
                    statut: 'actif',
                    anneeScolaire: { active: true },
                  },
                },
              },
            }
          : {}),
      };

      const [total, evenements] = await Promise.all([
        app.prisma.evenementDiscipline.count({ where }),
        app.prisma.evenementDiscipline.findMany({
          where,
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          select: SELECT_EVENEMENT,
        }),
      ]);

      return {
        data: evenements.map(versEvenement),
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
        },
      };
    },
  );

  // ─── Consigner un événement ────────────────────────────────────────────────
  app.post('/', { preHandler: [app.requirePermission('presences.saisir')] }, async (request, reply) => {
    const auth = request.authUser!;
    const input = parseOrThrow(creerEvenementDisciplineSchema, request.body);

    const eleve = await app.prisma.eleve.findFirst({
      where: { id: input.eleveId, ecoleId: auth.ecoleId },
      select: { id: true, nom: true, prenom: true },
    });
    if (!eleve) throw notFound('Élève introuvable.');
    await verifierEnseignant(app, auth, eleve.id);

    const cree = await app.prisma.evenementDiscipline.create({
      data: {
        ecoleId: auth.ecoleId,
        eleveId: eleve.id,
        date: dateOu(input.date),
        type: input.type,
        motif: input.motif,
        sanction: input.sanction?.trim() ? input.sanction.trim() : null,
        dureeJours: input.dureeJours ?? null,
        saisiParId: auth.id,
      },
      select: SELECT_EVENEMENT,
    });

    await journaliser(app, {
      action: 'discipline.creer',
      entite: 'EvenementDiscipline',
      entiteId: cree.id,
      apres: {
        eleve: `${eleve.prenom} ${eleve.nom}`,
        type: cree.type,
        motif: cree.motif,
        sanction: cree.sanction,
        dureeJours: cree.dureeJours,
      },
      utilisateur: auth,
      ip: request.ip,
    });

    return reply.code(201).send(versEvenement(cree));
  });

  // ─── Corriger un événement ─────────────────────────────────────────────────
  app.patch('/:id', { preHandler: [app.requirePermission('presences.saisir')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(modifierEvenementDisciplineSchema, request.body);

    const existant = await app.prisma.evenementDiscipline.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: {
        id: true,
        date: true,
        type: true,
        motif: true,
        sanction: true,
        dureeJours: true,
        saisiParId: true,
      },
    });
    if (!existant) throw notFound('Événement introuvable.');
    if (auth.role === 'enseignant' && existant.saisiParId !== auth.id) {
      throw forbidden('Vous ne pouvez modifier que les événements que vous avez consignés.');
    }

    const donnees: {
      date?: Date;
      type?: TypeEvenementDiscipline;
      motif?: string;
      sanction?: string | null;
      dureeJours?: number | null;
    } = {};
    if (input.date !== undefined) donnees.date = dateOu(input.date);
    if (input.type !== undefined) donnees.type = input.type;
    if (input.motif !== undefined) donnees.motif = input.motif;
    if (input.sanction !== undefined) donnees.sanction = input.sanction?.trim() ? input.sanction.trim() : null;
    if (input.dureeJours !== undefined) donnees.dureeJours = input.dureeJours;

    const maj = await app.prisma.evenementDiscipline.update({
      where: { id },
      data: donnees,
      select: SELECT_EVENEMENT,
    });

    await journaliser(app, {
      action: 'discipline.modifier',
      entite: 'EvenementDiscipline',
      entiteId: id,
      avant: {
        date: isoDe(existant.date),
        type: existant.type,
        motif: existant.motif,
        sanction: existant.sanction,
        dureeJours: existant.dureeJours,
      },
      apres: {
        date: isoDe(maj.date),
        type: maj.type,
        motif: maj.motif,
        sanction: maj.sanction,
        dureeJours: maj.dureeJours,
      },
      utilisateur: auth,
      ip: request.ip,
    });

    return versEvenement(maj);
  });

  // ─── Supprimer un événement ────────────────────────────────────────────────
  app.delete('/:id', { preHandler: [app.requirePermission('presences.saisir')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);

    const existant = await app.prisma.evenementDiscipline.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, type: true, motif: true, saisiParId: true, eleveId: true },
    });
    if (!existant) throw notFound('Événement introuvable.');
    if (auth.role === 'enseignant' && existant.saisiParId !== auth.id) {
      throw forbidden('Vous ne pouvez supprimer que les événements que vous avez consignés.');
    }

    await app.prisma.evenementDiscipline.delete({ where: { id } });

    await journaliser(app, {
      action: 'discipline.supprimer',
      entite: 'EvenementDiscipline',
      entiteId: id,
      avant: { eleveId: existant.eleveId, type: existant.type, motif: existant.motif },
      utilisateur: auth,
      ip: request.ip,
    });

    return { ok: true };
  });
}
