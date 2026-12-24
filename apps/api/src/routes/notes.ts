import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  analyserImportNotes,
  can,
  grilleNotesQuerySchema,
  importNotesSchema,
  NOTE_TYPES,
  saisirNotesSchema,
} from '@scolango/domain';
import { AppError, badRequest, forbidden, notFound } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
import { parseOrThrow } from '../lib/validation.js';

/** Accès réservé au personnel pédagogique (saisie ou verrouillage des notes). */
async function personnelPedagogique(request: FastifyRequest): Promise<void> {
  const utilisateur = request.authUser;
  if (!utilisateur) throw forbidden();
  if (!can(utilisateur.role, 'notes.saisir') && !can(utilisateur.role, 'notes.verrouiller')) {
    throw forbidden('Accès réservé au personnel pédagogique.');
  }
}

interface ContexteNote {
  cm: {
    id: string;
    coefficient: number;
    enseignantId: string | null;
    classeId: string;
    classe: { id: string; nom: string; anneeScolaireId: string };
    matiere: { id: string; code: string; nom: string };
    enseignant: { nom: string; prenom: string } | null;
  };
  periode: {
    id: string;
    nom: string;
    verrouillee: boolean;
    anneeScolaireId: string;
    dateLimiteSaisie: Date | null;
  };
}

async function chargerContexte(
  app: FastifyInstance,
  ecoleId: string,
  classeMatiereId: string,
  periodeId: string,
): Promise<ContexteNote> {
  const [cm, periode] = await Promise.all([
    app.prisma.classeMatiere.findFirst({
      where: { id: classeMatiereId, ecoleId },
      select: {
        id: true,
        coefficient: true,
        enseignantId: true,
        classeId: true,
        classe: { select: { id: true, nom: true, anneeScolaireId: true } },
        matiere: { select: { id: true, code: true, nom: true } },
        enseignant: { select: { nom: true, prenom: true } },
      },
    }),
    app.prisma.periode.findFirst({
      where: { id: periodeId, ecoleId },
      select: {
        id: true,
        nom: true,
        verrouillee: true,
        anneeScolaireId: true,
        dateLimiteSaisie: true,
      },
    }),
  ]);
  if (!cm) throw notFound('Matière de classe introuvable.');
  if (!periode) throw notFound('Période introuvable.');
  if (periode.anneeScolaireId !== cm.classe.anneeScolaireId) {
    throw badRequest('PERIODE_HORS_ANNEE', 'Cette période n’appartient pas à l’année scolaire de la classe.');
  }
  return { cm, periode };
}

/**
 * Un enseignant ne saisit que pour les matières dont il est responsable ;
 * les rôles portant `notes.verrouiller` (censeur, directeur, admin) peuvent tout saisir.
 */
function verifierDroitSaisie(
  auth: NonNullable<FastifyRequest['authUser']>,
  cm: ContexteNote['cm'],
): void {
  if (can(auth.role, 'notes.verrouiller')) return;
  if (auth.role === 'enseignant' && cm.enseignantId === auth.id) return;
  throw forbidden('Vous ne pouvez saisir que les notes des matières dont vous êtes l’enseignant.');
}

function verifierPeriodeOuverte(periode: ContexteNote['periode']): void {
  if (periode.verrouillee) {
    throw new AppError(
      409,
      'PERIODE_VERROUILLEE',
      `La période « ${periode.nom} » est verrouillée : les notes ne peuvent plus être modifiées.`,
    );
  }
}

function statistiquesDe(valeurs: readonly number[]) {
  if (valeurs.length === 0) {
    return { moyenne: null, min: null, max: null, nombreNotes: 0, tauxReussite: null };
  }
  const somme = valeurs.reduce((total, v) => total + v, 0);
  return {
    moyenne: Math.round((somme / valeurs.length) * 100) / 100,
    min: Math.min(...valeurs),
    max: Math.max(...valeurs),
    nombreNotes: valeurs.length,
    tauxReussite: Math.round((valeurs.filter((v) => v >= 10).length / valeurs.length) * 1000) / 10,
  };
}

export async function notesRoutes(app: FastifyInstance): Promise<void> {
  // ─── Grille de saisie (classe-matière × période × type d'évaluation) ──────
  app.get(
    '/grille',
    { preHandler: [app.requirePermission('notes.lire'), personnelPedagogique] },
    async (request) => {
      const auth = request.authUser!;
      const query = parseOrThrow(grilleNotesQuerySchema, request.query);
      const { cm, periode } = await chargerContexte(app, auth.ecoleId, query.classeMatiereId, query.periodeId);

      const inscriptions = await app.prisma.inscription.findMany({
        where: {
          ecoleId: auth.ecoleId,
          classeId: cm.classeId,
          anneeScolaireId: cm.classe.anneeScolaireId,
          statut: 'actif',
        },
        orderBy: [{ eleve: { nom: 'asc' } }, { eleve: { prenom: 'asc' } }],
        select: { eleve: { select: { id: true, matricule: true, nom: true, prenom: true } } },
      });
      const eleveIds = inscriptions.map((i) => i.eleve.id);
      const notes = eleveIds.length > 0
        ? await app.prisma.note.findMany({
            where: {
              ecoleId: auth.ecoleId,
              classeMatiereId: cm.id,
              periodeId: periode.id,
              type: query.type,
              eleveId: { in: eleveIds },
            },
            select: { id: true, eleveId: true, valeur: true, dateEvaluation: true },
          })
        : [];
      const parEleve = new Map(notes.map((n) => [n.eleveId, n]));

      const eleves = inscriptions.map(({ eleve }) => {
        const note = parEleve.get(eleve.id);
        return {
          id: eleve.id,
          matricule: eleve.matricule,
          nom: eleve.nom,
          prenom: eleve.prenom,
          note: note ? Number(note.valeur) : null,
          noteId: note?.id ?? null,
          dateEvaluation: note?.dateEvaluation ? note.dateEvaluation.toISOString().slice(0, 10) : null,
        };
      });

      return {
        classeMatiere: {
          id: cm.id,
          coefficient: cm.coefficient,
          matiere: cm.matiere,
          enseignant: cm.enseignant,
          classe: { id: cm.classe.id, nom: cm.classe.nom },
        },
        periode: {
          id: periode.id,
          nom: periode.nom,
          verrouillee: periode.verrouillee,
          dateLimiteSaisie: periode.dateLimiteSaisie
            ? periode.dateLimiteSaisie.toISOString().slice(0, 10)
            : null,
        },
        type: query.type,
        types: [...NOTE_TYPES],
        eleves,
        statistiques: statistiquesDe(
          eleves.map((e) => e.note).filter((v): v is number => v !== null),
        ),
        peutSaisir:
          can(auth.role, 'notes.verrouiller') ||
          (auth.role === 'enseignant' && cm.enseignantId === auth.id),
      };
    },
  );

  // ─── Enregistrement groupé (une valeur par élève ; null = effacer) ─────────
  app.put('/grille', { preHandler: [app.requirePermission('notes.saisir')] }, async (request) => {
    const auth = request.authUser!;
    const input = parseOrThrow(saisirNotesSchema, request.body);
    const { cm, periode } = await chargerContexte(app, auth.ecoleId, input.classeMatiereId, input.periodeId);
    verifierDroitSaisie(auth, cm);
    verifierPeriodeOuverte(periode);

    const inscriptions = await app.prisma.inscription.findMany({
      where: {
        ecoleId: auth.ecoleId,
        classeId: cm.classeId,
        anneeScolaireId: cm.classe.anneeScolaireId,
        statut: 'actif',
      },
      select: { eleveId: true },
    });
    const autorises = new Set(inscriptions.map((i) => i.eleveId));
    if (input.notes.some((n) => !autorises.has(n.eleveId))) {
      throw badRequest('ELEVE_HORS_CLASSE', 'Un élève transmis n’est pas inscrit dans cette classe.');
    }

    let enregistrees = 0;
    let supprimees = 0;
    await app.prisma.$transaction(async (tx) => {
      for (const { eleveId, valeur } of input.notes) {
        if (valeur === null) {
          const resultat = await tx.note.deleteMany({
            where: {
              ecoleId: auth.ecoleId,
              eleveId,
              classeMatiereId: cm.id,
              periodeId: periode.id,
              type: input.type,
            },
          });
          supprimees += resultat.count;
        } else {
          const resultat = await tx.note.updateMany({
            where: {
              ecoleId: auth.ecoleId,
              eleveId,
              classeMatiereId: cm.id,
              periodeId: periode.id,
              type: input.type,
            },
            data: { valeur, saisieParId: auth.id },
          });
          if (resultat.count === 0) {
            await tx.note.create({
              data: {
                ecoleId: auth.ecoleId,
                eleveId,
                classeMatiereId: cm.id,
                periodeId: periode.id,
                type: input.type,
                valeur,
                saisieParId: auth.id,
              },
            });
          }
          enregistrees += 1;
        }
      }
    });

    await journaliser(app, {
      action: 'notes.saisir',
      entite: 'Note',
      entiteId: cm.id,
      apres: {
        classe: cm.classe.nom,
        matiere: cm.matiere.code,
        periode: periode.nom,
        type: input.type,
        enregistrees,
        supprimees,
      },
      utilisateur: auth,
      ip: request.ip,
    });

    return { ok: true, enregistrees, supprimees };
  });

  // ─── Import CSV (matricule ; note) ─────────────────────────────────────────
  app.post('/import', { preHandler: [app.requirePermission('notes.saisir')] }, async (request) => {
    const auth = request.authUser!;
    const input = parseOrThrow(importNotesSchema, request.body);
    const { cm, periode } = await chargerContexte(app, auth.ecoleId, input.classeMatiereId, input.periodeId);
    verifierDroitSaisie(auth, cm);
    verifierPeriodeOuverte(periode);

    const analyse = analyserImportNotes(input.csv);
    const inscriptions = await app.prisma.inscription.findMany({
      where: {
        ecoleId: auth.ecoleId,
        classeId: cm.classeId,
        anneeScolaireId: cm.classe.anneeScolaireId,
        statut: 'actif',
      },
      select: {
        eleveId: true,
        eleve: { select: { matricule: true, nom: true, prenom: true } },
      },
    });
    const parMatricule = new Map(inscriptions.map((i) => [i.eleve.matricule.toUpperCase(), i]));

    const lignes = analyse.lignes.map((ligne) => {
      const erreurs = [...ligne.erreurs];
      const eleve = ligne.matricule ? parMatricule.get(ligne.matricule) : undefined;
      if (ligne.matricule && !eleve) erreurs.push('Matricule inconnu dans cette classe.');
      return {
        numero: ligne.numero,
        matricule: ligne.matricule,
        valeur: ligne.valeur,
        eleve: eleve ? { id: eleve.eleveId, nom: eleve.eleve.nom, prenom: eleve.eleve.prenom } : null,
        erreurs,
      };
    });

    const valides = lignes.filter((l) => l.erreurs.length === 0 && l.eleve);
    const resume = {
      colonnesManquantes: analyse.colonnesManquantes,
      total: lignes.length,
      valides: valides.length,
      invalides: lignes.length - valides.length,
      enregistrees: 0,
      ignorees: 0,
      lignes,
    };

    if (analyse.colonnesManquantes.length > 0 || valides.length === 0) return resume;

    let enregistrees = 0;
    let ignorees = 0;
    await app.prisma.$transaction(async (tx) => {
      for (const ligne of valides) {
        if (ligne.valeur === null) {
          ignorees += 1;
          continue;
        }
        const eleveId = ligne.eleve!.id;
        const resultat = await tx.note.updateMany({
          where: {
            ecoleId: auth.ecoleId,
            eleveId,
            classeMatiereId: cm.id,
            periodeId: periode.id,
            type: input.type,
          },
          data: { valeur: ligne.valeur, saisieParId: auth.id },
        });
        if (resultat.count === 0) {
          await tx.note.create({
            data: {
              ecoleId: auth.ecoleId,
              eleveId,
              classeMatiereId: cm.id,
              periodeId: periode.id,
              type: input.type,
              valeur: ligne.valeur,
              saisieParId: auth.id,
            },
          });
        }
        enregistrees += 1;
      }
    });

    await journaliser(app, {
      action: 'notes.importer',
      entite: 'Note',
      entiteId: cm.id,
      apres: {
        classe: cm.classe.nom,
        matiere: cm.matiere.code,
        periode: periode.nom,
        type: input.type,
        enregistrees,
        ignorees,
      },
      utilisateur: auth,
      ip: request.ip,
    });

    return { ...resume, enregistrees, ignorees };
  });
}
