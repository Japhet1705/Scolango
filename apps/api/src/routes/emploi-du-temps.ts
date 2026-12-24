import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@scolango/db';
import {
  LIBELLES_JOUR,
  creneauSchema,
  detecterConflitsCreneaux,
  emploiDuTempsQuerySchema,
  idParamSchema,
  type ConflitCreneau,
} from '@scolango/domain';
import { AppError, badRequest, forbidden, notFound } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
import { parseOrThrow } from '../lib/validation.js';

const SELECT_CRENEAU = {
  id: true,
  jour: true,
  heureDebut: true,
  heureFin: true,
  salle: true,
  matiere: { select: { id: true, code: true, nom: true } },
  enseignant: { select: { id: true, nom: true, prenom: true } },
  classe: { select: { id: true, nom: true } },
} satisfies Prisma.CreneauSelect;

type CreneauCharge = Prisma.CreneauGetPayload<{ select: typeof SELECT_CRENEAU }>;

function versCreneau(c: CreneauCharge) {
  return {
    id: c.id,
    jour: c.jour,
    heureDebut: c.heureDebut,
    heureFin: c.heureFin,
    salle: c.salle,
    matiere: c.matiere,
    enseignant: c.enseignant,
    classe: c.classe,
  };
}

const ORDRE_CRENEAUX = [
  { jour: 'asc' as const },
  { heureDebut: 'asc' as const },
  { heureFin: 'asc' as const },
];

interface CandidatCreneau {
  id?: string;
  jour: number;
  heureDebut: string;
  heureFin: string;
  classeId: string;
  enseignantId: string | null;
  salle: string | null;
}

/** Vérifie les conflits classe / enseignant / salle et lève 409 `CONFLIT_HORAIRE` sinon. */
async function verifierConflits(app: FastifyInstance, ecoleId: string, candidat: CandidatCreneau): Promise<void> {
  const existants = await app.prisma.creneau.findMany({
    where: {
      ecoleId,
      jour: candidat.jour,
      ...(candidat.id ? { id: { not: candidat.id } } : {}),
    },
    select: {
      id: true,
      jour: true,
      heureDebut: true,
      heureFin: true,
      classeId: true,
      enseignantId: true,
      salle: true,
      classe: { select: { nom: true } },
      matiere: { select: { nom: true } },
    },
  });
  const conflits = detecterConflitsCreneaux(existants, candidat);
  if (conflits.length === 0) return;

  const details = conflits.map((conflit) => {
    const existant = existants.find((e) => e.id === conflit.creneauId);
    return {
      ...conflit,
      classe: existant?.classe.nom ?? null,
      matiere: existant?.matiere.nom ?? null,
    };
  });
  const premier: ConflitCreneau & { classe: string | null; matiere: string | null } = details[0]!;
  const messages = details.map((c) => {
    const cours = `${c.classe ?? 'une classe'} (${c.matiere ?? 'matière inconnue'})`;
    if (c.type === 'classe') return `la classe a déjà cours en ${cours}`;
    if (c.type === 'enseignant') return `l’enseignant a déjà cours avec ${cours}`;
    return `la salle ${c.salle ?? ''} est déjà occupée par ${cours}`;
  });
  throw new AppError(
    409,
    'CONFLIT_HORAIRE',
    `Conflit d’emploi du temps le ${LIBELLES_JOUR[premier.jour] ?? premier.jour} de ${premier.heureDebut} à ${premier.heureFin} : ${messages.join(' ; ')}.`,
    details,
  );
}

export async function emploiDuTempsRoutes(app: FastifyInstance): Promise<void> {
  // ─── Lecture : emploi du temps d'une classe ou d'un enseignant ────────────
  app.get('/', { preHandler: [app.requirePermission('emploi_du_temps.lire')] }, async (request) => {
    const auth = request.authUser!;
    const query = parseOrThrow(emploiDuTempsQuerySchema, request.query);

    // Un élève ne consulte que l'emploi du temps de sa classe.
    if (auth.role === 'eleve') {
      const annee = await app.prisma.anneeScolaire.findFirst({
        where: { ecoleId: auth.ecoleId, active: true },
        select: { id: true },
      });
      const eleve = await app.prisma.eleve.findFirst({
        where: { ecoleId: auth.ecoleId, utilisateurId: auth.id },
        select: {
          inscriptions: {
            where: annee ? { anneeScolaireId: annee.id } : undefined,
            orderBy: { dateEntree: 'desc' },
            take: 1,
            select: { classe: { select: { id: true, nom: true } } },
          },
        },
      });
      const classe = eleve?.inscriptions[0]?.classe ?? null;
      if (!classe) return { classe: null, enseignant: null, data: [] };
      if (query.classeId && query.classeId !== classe.id) {
        throw forbidden('Vous ne consultez que l’emploi du temps de votre classe.');
      }
      const creneaux = await app.prisma.creneau.findMany({
        where: { ecoleId: auth.ecoleId, classeId: classe.id },
        orderBy: ORDRE_CRENEAUX,
        select: SELECT_CRENEAU,
      });
      return { classe, enseignant: null, data: creneaux.map(versCreneau) };
    }

    if (!query.classeId && !query.enseignantId) {
      throw badRequest('PARAMETRE_MANQUANT', 'Précisez une classe ou un enseignant.');
    }

    if (query.classeId) {
      const classe = await app.prisma.classe.findFirst({
        where: { id: query.classeId, ecoleId: auth.ecoleId },
        select: { id: true, nom: true },
      });
      if (!classe) throw notFound('Classe introuvable.');
      const creneaux = await app.prisma.creneau.findMany({
        where: { ecoleId: auth.ecoleId, classeId: classe.id },
        orderBy: ORDRE_CRENEAUX,
        select: SELECT_CRENEAU,
      });
      return { classe, enseignant: null, data: creneaux.map(versCreneau) };
    }

    const enseignant = await app.prisma.utilisateur.findFirst({
      where: { id: query.enseignantId, ecoleId: auth.ecoleId, actif: true },
      select: { id: true, nom: true, prenom: true },
    });
    if (!enseignant) throw notFound('Enseignant introuvable.');
    const creneaux = await app.prisma.creneau.findMany({
      where: { ecoleId: auth.ecoleId, enseignantId: enseignant.id },
      orderBy: ORDRE_CRENEAUX,
      select: SELECT_CRENEAU,
    });
    return { classe: null, enseignant, data: creneaux.map(versCreneau) };
  });

  // ─── Création d'un créneau ─────────────────────────────────────────────────
  app.post('/', { preHandler: [app.requirePermission('emploi_du_temps.ecrire')] }, async (request, reply) => {
    const auth = request.authUser!;
    const input = parseOrThrow(creneauSchema, request.body);

    const classe = await app.prisma.classe.findFirst({
      where: { id: input.classeId, ecoleId: auth.ecoleId },
      select: { id: true, nom: true },
    });
    if (!classe) throw notFound('Classe introuvable.');

    const cm = await app.prisma.classeMatiere.findFirst({
      where: { ecoleId: auth.ecoleId, classeId: classe.id, matiereId: input.matiereId },
      select: { id: true, enseignantId: true },
    });
    if (!cm) throw badRequest('MATIERE_HORS_CLASSE', 'Cette matière n’est pas enseignée dans cette classe.');

    let enseignantId: string | null = input.enseignantId === undefined ? (cm.enseignantId ?? null) : input.enseignantId;
    if (enseignantId) {
      const enseignant = await app.prisma.utilisateur.findFirst({
        where: { id: enseignantId, ecoleId: auth.ecoleId, actif: true },
        select: { id: true },
      });
      if (!enseignant) throw badRequest('ENSEIGNANT_INVALIDE', 'Enseignant introuvable.');
      enseignantId = enseignant.id;
    }
    const salle = input.salle?.trim() ? input.salle.trim() : null;

    await verifierConflits(app, auth.ecoleId, {
      jour: input.jour,
      heureDebut: input.heureDebut,
      heureFin: input.heureFin,
      classeId: classe.id,
      enseignantId,
      salle,
    });

    const cree = await app.prisma.creneau.create({
      data: {
        ecoleId: auth.ecoleId,
        classeId: classe.id,
        matiereId: input.matiereId,
        enseignantId,
        jour: input.jour,
        heureDebut: input.heureDebut,
        heureFin: input.heureFin,
        salle,
      },
      select: SELECT_CRENEAU,
    });

    await journaliser(app, {
      action: 'creneau.creer',
      entite: 'Creneau',
      entiteId: cree.id,
      apres: {
        classe: classe.nom,
        matiere: cree.matiere.code,
        jour: cree.jour,
        heureDebut: cree.heureDebut,
        heureFin: cree.heureFin,
        salle: cree.salle,
      },
      utilisateur: auth,
      ip: request.ip,
    });

    return reply.code(201).send(versCreneau(cree));
  });

  // ─── Modification d'un créneau ─────────────────────────────────────────────
  app.patch('/:id', { preHandler: [app.requirePermission('emploi_du_temps.ecrire')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(creneauSchema, request.body);

    const existant = await app.prisma.creneau.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, classeId: true, matiereId: true, jour: true, heureDebut: true, heureFin: true, salle: true, enseignantId: true },
    });
    if (!existant) throw notFound('Créneau introuvable.');

    const classe = await app.prisma.classe.findFirst({
      where: { id: input.classeId, ecoleId: auth.ecoleId },
      select: { id: true, nom: true },
    });
    if (!classe) throw notFound('Classe introuvable.');

    const cm = await app.prisma.classeMatiere.findFirst({
      where: { ecoleId: auth.ecoleId, classeId: classe.id, matiereId: input.matiereId },
      select: { id: true, enseignantId: true },
    });
    if (!cm) throw badRequest('MATIERE_HORS_CLASSE', 'Cette matière n’est pas enseignée dans cette classe.');

    let enseignantId: string | null = input.enseignantId === undefined ? (cm.enseignantId ?? null) : input.enseignantId;
    if (enseignantId) {
      const enseignant = await app.prisma.utilisateur.findFirst({
        where: { id: enseignantId, ecoleId: auth.ecoleId, actif: true },
        select: { id: true },
      });
      if (!enseignant) throw badRequest('ENSEIGNANT_INVALIDE', 'Enseignant introuvable.');
      enseignantId = enseignant.id;
    }
    const salle = input.salle?.trim() ? input.salle.trim() : null;

    await verifierConflits(app, auth.ecoleId, {
      id: existant.id,
      jour: input.jour,
      heureDebut: input.heureDebut,
      heureFin: input.heureFin,
      classeId: classe.id,
      enseignantId,
      salle,
    });

    const maj = await app.prisma.creneau.update({
      where: { id },
      data: {
        classeId: classe.id,
        matiereId: input.matiereId,
        enseignantId,
        jour: input.jour,
        heureDebut: input.heureDebut,
        heureFin: input.heureFin,
        salle,
      },
      select: SELECT_CRENEAU,
    });

    await journaliser(app, {
      action: 'creneau.modifier',
      entite: 'Creneau',
      entiteId: id,
      avant: {
        jour: existant.jour,
        heureDebut: existant.heureDebut,
        heureFin: existant.heureFin,
        salle: existant.salle,
        classeId: existant.classeId,
        matiereId: existant.matiereId,
      },
      apres: {
        jour: maj.jour,
        heureDebut: maj.heureDebut,
        heureFin: maj.heureFin,
        salle: maj.salle,
        classe: classe.nom,
        matiere: maj.matiere.code,
      },
      utilisateur: auth,
      ip: request.ip,
    });

    return versCreneau(maj);
  });

  // ─── Suppression d'un créneau ──────────────────────────────────────────────
  app.delete('/:id', { preHandler: [app.requirePermission('emploi_du_temps.ecrire')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);

    const existant = await app.prisma.creneau.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: {
        id: true,
        jour: true,
        heureDebut: true,
        heureFin: true,
        salle: true,
        matiere: { select: { code: true } },
        classe: { select: { nom: true } },
        _count: { select: { presences: true } },
      },
    });
    if (!existant) throw notFound('Créneau introuvable.');

    await app.prisma.creneau.delete({ where: { id } });

    await journaliser(app, {
      action: 'creneau.supprimer',
      entite: 'Creneau',
      entiteId: id,
      avant: {
        classe: existant.classe.nom,
        matiere: existant.matiere.code,
        jour: existant.jour,
        heureDebut: existant.heureDebut,
        heureFin: existant.heureFin,
        salle: existant.salle,
        presencesLiees: existant._count.presences,
      },
      utilisateur: auth,
      ip: request.ip,
    });

    return { ok: true };
  });
}
