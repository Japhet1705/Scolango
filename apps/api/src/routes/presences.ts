import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  appelQuerySchema,
  can,
  compterAssiduite,
  enregistrerAppelSchema,
  idParamSchema,
  joursAbsenceDistincts,
  jourSemaine,
  justifierPresenceSchema,
  nombreJoursOuvres,
  presenceEleveQuerySchema,
  suiviPresencesQuerySchema,
  tauxPresence,
  type CompteurAssiduite,
  type EvenementPresence,
  type StatutPresence,
} from '@scolango/domain';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
import { parseOrThrow } from '../lib/validation.js';
import { chargerParametresEcole } from '../lib/parametres.js';

const dateOu = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
const isoDe = (date: Date): string => date.toISOString().slice(0, 10);
const aujourdHui = (): string => new Date().toISOString().slice(0, 10);

type Auth = NonNullable<FastifyRequest['authUser']>;

/** Accès réservé au personnel (les comptes parent / élève passent par /mes et /eleves/:id). */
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

/** Parent / élève : accès limité à ses propres absences (ou celles de ses enfants). */
async function verifierAccesEleve(app: FastifyInstance, auth: Auth, eleveId: string): Promise<void> {
  if (auth.role !== 'parent' && auth.role !== 'eleve') return;
  const eleve = await app.prisma.eleve.findFirst({
    where: { id: eleveId, ecoleId: auth.ecoleId },
    select: {
      utilisateurId: true,
      tuteurs: { select: { tuteur: { select: { utilisateurId: true } } } },
    },
  });
  const autorise = Boolean(
    eleve &&
      (eleve.utilisateurId === auth.id ||
        eleve.tuteurs.some((lien) => lien.tuteur.utilisateurId === auth.id)),
  );
  if (!autorise) throw forbidden('Accès limité à vos propres absences.');
}

interface EleveSuivi {
  id: string;
  matricule: string;
  nom: string;
  prenom: string;
  classe: { id: string; nom: string } | null;
}

async function elevesDuCompte(app: FastifyInstance, auth: Auth): Promise<EleveSuivi[]> {
  const annee = await app.prisma.anneeScolaire.findFirst({
    where: { ecoleId: auth.ecoleId, active: true },
    select: { id: true },
  });
  if (!annee) return [];
  const where =
    auth.role === 'eleve'
      ? { ecoleId: auth.ecoleId, utilisateurId: auth.id }
      : { ecoleId: auth.ecoleId, tuteurs: { some: { tuteur: { utilisateurId: auth.id } } } };
  const eleves = await app.prisma.eleve.findMany({
    where,
    orderBy: [{ nom: 'asc' }, { prenom: 'asc' }],
    select: {
      id: true,
      matricule: true,
      nom: true,
      prenom: true,
      inscriptions: {
        where: { anneeScolaireId: annee.id },
        orderBy: { dateEntree: 'desc' },
        take: 1,
        select: { classe: { select: { id: true, nom: true } } },
      },
    },
  });
  return eleves.map((eleve) => ({
    id: eleve.id,
    matricule: eleve.matricule,
    nom: eleve.nom,
    prenom: eleve.prenom,
    classe: eleve.inscriptions[0]?.classe ?? null,
  }));
}

const versEvenementPresence = (p: {
  statut: string;
  justifie: boolean;
  date: Date;
}): EvenementPresence => ({
  statut: p.statut as StatutPresence,
  justifie: p.justifie,
  date: isoDe(p.date),
});

const resumeAssiduite = (
  evenements: readonly EvenementPresence[],
  joursOuvres: number,
): CompteurAssiduite & { joursOuvres: number; tauxPresence: number | null } => ({
  ...compterAssiduite(evenements),
  joursOuvres,
  tauxPresence: tauxPresence(joursAbsenceDistincts(evenements), joursOuvres),
});

export async function presencesRoutes(app: FastifyInstance): Promise<void> {
  // ─── Grille d'appel d'une classe pour une date (et un créneau ou la journée) ─
  app.get(
    '/appel',
    { preHandler: [app.requirePermission('presences.lire'), personnelVieScolaire] },
    async (request) => {
      const auth = request.authUser!;
      const query = parseOrThrow(appelQuerySchema, request.query);
      const date = query.date ?? aujourdHui();
      const jour = jourSemaine(date);

      const classe = await app.prisma.classe.findFirst({
        where: { id: query.classeId, ecoleId: auth.ecoleId },
        select: { id: true, nom: true, anneeScolaireId: true },
      });
      if (!classe) throw notFound('Classe introuvable.');

      const [inscriptions, creneauxJour] = await Promise.all([
        app.prisma.inscription.findMany({
          where: {
            ecoleId: auth.ecoleId,
            classeId: classe.id,
            anneeScolaireId: classe.anneeScolaireId,
            statut: 'actif',
          },
          orderBy: [{ eleve: { nom: 'asc' } }, { eleve: { prenom: 'asc' } }],
          select: { eleve: { select: { id: true, matricule: true, nom: true, prenom: true } } },
        }),
        app.prisma.creneau.findMany({
          where: { ecoleId: auth.ecoleId, classeId: classe.id, jour },
          orderBy: [{ heureDebut: 'asc' }, { heureFin: 'asc' }],
          select: {
            id: true,
            jour: true,
            heureDebut: true,
            heureFin: true,
            salle: true,
            matiere: { select: { id: true, code: true, nom: true } },
            enseignant: { select: { id: true, nom: true, prenom: true } },
            classe: { select: { id: true, nom: true } },
          },
        }),
      ]);

      let creneau: (typeof creneauxJour)[number] | null = null;
      if (query.creneauId) {
        creneau = creneauxJour.find((c) => c.id === query.creneauId) ?? null;
        if (!creneau) {
          const existe = await app.prisma.creneau.findFirst({
            where: { id: query.creneauId, ecoleId: auth.ecoleId },
            select: { id: true, classeId: true },
          });
          if (!existe) throw notFound('Créneau introuvable.');
          if (existe.classeId !== classe.id) {
            throw badRequest('CRENEAU_INVALIDE', 'Ce créneau n’appartient pas à cette classe.');
          }
          throw badRequest('CRENEAU_HORS_JOUR', 'Ce créneau n’a pas cours le jour choisi.');
        }
      }

      const eleveIds = inscriptions.map((i) => i.eleve.id);
      const presences =
        eleveIds.length > 0
          ? await app.prisma.presence.findMany({
              where: {
                ecoleId: auth.ecoleId,
                date: dateOu(date),
                creneauId: creneau?.id ?? null,
                eleveId: { in: eleveIds },
              },
              select: { id: true, eleveId: true, statut: true, motif: true, justifie: true },
            })
          : [];
      const parEleve = new Map(presences.map((p) => [p.eleveId, p]));

      const eleves = inscriptions.map(({ eleve }) => {
        const presence = parEleve.get(eleve.id);
        return {
          id: eleve.id,
          matricule: eleve.matricule,
          nom: eleve.nom,
          prenom: eleve.prenom,
          statut: (presence?.statut ?? null) as StatutPresence | null,
          motif: presence?.motif ?? null,
          justifie: presence?.justifie ?? false,
          presenceId: presence?.id ?? null,
        };
      });
      const presents = eleves.filter((e) => e.statut === 'present').length;
      const absents = eleves.filter((e) => e.statut === 'absent').length;
      const retards = eleves.filter((e) => e.statut === 'retard').length;
      const appeles = presents + absents + retards;

      return {
        classe: { id: classe.id, nom: classe.nom, effectif: inscriptions.length },
        date,
        jour,
        jourOuvre: jour >= 1 && jour <= 6,
        creneau,
        creneauxJour,
        eleves,
        statistiques: {
          effectif: eleves.length,
          appeles,
          presents,
          absents,
          retards,
          nonAppeles: eleves.length - appeles,
        },
        peutSaisir: can(auth.role, 'presences.saisir'),
      };
    },
  );

  // ─── Enregistrement de l'appel (un statut par élève) ───────────────────────
  app.put('/appel', { preHandler: [app.requirePermission('presences.saisir')] }, async (request) => {
    const auth = request.authUser!;
    const input = parseOrThrow(enregistrerAppelSchema, request.body);

    const classe = await app.prisma.classe.findFirst({
      where: { id: input.classeId, ecoleId: auth.ecoleId },
      select: { id: true, nom: true, anneeScolaireId: true },
    });
    if (!classe) throw notFound('Classe introuvable.');

    const inscriptions = await app.prisma.inscription.findMany({
      where: {
        ecoleId: auth.ecoleId,
        classeId: classe.id,
        anneeScolaireId: classe.anneeScolaireId,
        statut: 'actif',
      },
      select: { eleveId: true },
    });
    const autorises = new Set(inscriptions.map((i) => i.eleveId));
    const vus = new Set<string>();
    for (const ligne of input.lignes) {
      if (!autorises.has(ligne.eleveId)) {
        throw badRequest('ELEVE_HORS_CLASSE', 'Un élève transmis n’est pas inscrit dans cette classe.');
      }
      if (vus.has(ligne.eleveId)) {
        throw badRequest('DOUBLON', 'Un élève apparaît plusieurs fois dans l’appel.');
      }
      vus.add(ligne.eleveId);
    }

    let creneauId: string | null = null;
    let seance = 'Journée';
    if (input.creneauId) {
      const creneau = await app.prisma.creneau.findFirst({
        where: { id: input.creneauId, ecoleId: auth.ecoleId },
        select: {
          id: true,
          classeId: true,
          jour: true,
          heureDebut: true,
          heureFin: true,
          matiere: { select: { code: true } },
        },
      });
      if (!creneau) throw notFound('Créneau introuvable.');
      if (creneau.classeId !== classe.id) {
        throw badRequest('CRENEAU_INVALIDE', 'Ce créneau n’appartient pas à cette classe.');
      }
      if (creneau.jour !== jourSemaine(input.date)) {
        throw badRequest('CRENEAU_HORS_JOUR', 'Ce créneau n’a pas cours le jour choisi.');
      }
      creneauId = creneau.id;
      seance = `${creneau.heureDebut}–${creneau.heureFin} ${creneau.matiere.code}`;
    }

    const date = dateOu(input.date);
    let presents = 0;
    let absents = 0;
    let retards = 0;
    let enregistres = 0;

    await app.prisma.$transaction(async (tx) => {
      for (const ligne of input.lignes) {
        const estPresent = ligne.statut === 'present';
        const motif = estPresent ? null : ligne.motif?.trim() ? ligne.motif.trim() : null;
        const justifie = estPresent ? false : Boolean(ligne.justifie);
        const existante = await tx.presence.findFirst({
          where: { ecoleId: auth.ecoleId, eleveId: ligne.eleveId, date, creneauId },
          select: { id: true },
        });
        if (existante) {
          await tx.presence.update({
            where: { id: existante.id },
            data: { statut: ligne.statut, motif, justifie, saisiParId: auth.id },
          });
        } else {
          await tx.presence.create({
            data: {
              ecoleId: auth.ecoleId,
              eleveId: ligne.eleveId,
              date,
              creneauId,
              statut: ligne.statut,
              motif,
              justifie,
              saisiParId: auth.id,
            },
          });
        }
        enregistres += 1;
        if (ligne.statut === 'present') presents += 1;
        else if (ligne.statut === 'absent') absents += 1;
        else retards += 1;
      }
    });

    await journaliser(app, {
      action: 'presences.appel',
      entite: 'Presence',
      entiteId: creneauId ?? classe.id,
      apres: {
        classe: classe.nom,
        date: input.date,
        seance,
        enregistres,
        presents,
        absents,
        retards,
      },
      utilisateur: auth,
      ip: request.ip,
    });

    return { ok: true, enregistres, statistiques: { presents, absents, retards } };
  });

  // ─── Justifier (ou déjustifier) une absence ou un retard ───────────────────
  app.post('/:id/justifier', { preHandler: [app.requirePermission('presences.saisir')] }, async (request) => {
    const auth = request.authUser!;
    const { id } = parseOrThrow(idParamSchema, request.params);
    const input = parseOrThrow(justifierPresenceSchema, request.body);

    const presence = await app.prisma.presence.findFirst({
      where: { id, ecoleId: auth.ecoleId },
      select: { id: true, statut: true, justifie: true, motif: true, eleveId: true },
    });
    if (!presence) throw notFound('Présence introuvable.');
    if (presence.statut === 'present') {
      throw badRequest('STATUT_INVALIDE', 'Seules les absences et les retards peuvent être justifiés.');
    }

    const maj = await app.prisma.presence.update({
      where: { id },
      data: {
        justifie: input.justifie,
        ...(input.motif !== undefined ? { motif: input.motif?.trim() ? input.motif.trim() : null } : {}),
      },
      select: { id: true, justifie: true, motif: true },
    });

    await journaliser(app, {
      action: 'presence.justifier',
      entite: 'Presence',
      entiteId: id,
      avant: { justifie: presence.justifie, motif: presence.motif },
      apres: { justifie: maj.justifie, motif: maj.motif },
      utilisateur: auth,
      ip: request.ip,
    });

    return { ok: true, ...maj };
  });

  // ─── Suivi des absences d'une classe (période ou année) ────────────────────
  app.get(
    '/suivi',
    { preHandler: [app.requirePermission('presences.lire'), personnelVieScolaire] },
    async (request) => {
      const auth = request.authUser!;
      const parametres = await chargerParametresEcole(app, auth.ecoleId);
      const query = parseOrThrow(suiviPresencesQuerySchema, request.query);

      const classe = await app.prisma.classe.findFirst({
        where: { id: query.classeId, ecoleId: auth.ecoleId },
        select: {
          id: true,
          nom: true,
          anneeScolaireId: true,
          anneeScolaire: { select: { dateDebut: true, dateFin: true } },
        },
      });
      if (!classe) throw notFound('Classe introuvable.');

      let du = isoDe(classe.anneeScolaire.dateDebut);
      let au = isoDe(classe.anneeScolaire.dateFin);
      let periode: { id: string; nom: string } | null = null;
      if (query.periodeId) {
        const trouvee = await app.prisma.periode.findFirst({
          where: { id: query.periodeId, ecoleId: auth.ecoleId },
          select: { id: true, nom: true, anneeScolaireId: true, dateDebut: true, dateFin: true },
        });
        if (!trouvee) throw notFound('Période introuvable.');
        if (trouvee.anneeScolaireId !== classe.anneeScolaireId) {
          throw badRequest('PERIODE_HORS_ANNEE', 'Cette période n’appartient pas à l’année scolaire de la classe.');
        }
        periode = { id: trouvee.id, nom: trouvee.nom };
        du = isoDe(trouvee.dateDebut ?? classe.anneeScolaire.dateDebut);
        au = isoDe(trouvee.dateFin ?? classe.anneeScolaire.dateFin);
      }

      const inscriptions = await app.prisma.inscription.findMany({
        where: {
          ecoleId: auth.ecoleId,
          classeId: classe.id,
          anneeScolaireId: classe.anneeScolaireId,
          statut: 'actif',
        },
        orderBy: [{ eleve: { nom: 'asc' } }, { eleve: { prenom: 'asc' } }],
        select: { eleveId: true, eleve: { select: { id: true, matricule: true, nom: true, prenom: true } } },
      });
      const eleveIds = inscriptions.map((i) => i.eleveId);
      const presences =
        eleveIds.length > 0
          ? await app.prisma.presence.findMany({
              where: {
                ecoleId: auth.ecoleId,
                eleveId: { in: eleveIds },
                date: { gte: dateOu(du), lte: dateOu(au) },
                statut: { in: ['absent', 'retard'] },
              },
              select: { eleveId: true, date: true, statut: true, justifie: true },
            })
          : [];

      const evenements = presences.map((p) => ({ eleveId: p.eleveId, ...versEvenementPresence(p) }));
      const parEleve = new Map<string, EvenementPresence[]>();
      for (const evenement of evenements) {
        const liste = parEleve.get(evenement.eleveId) ?? [];
        liste.push(evenement);
        parEleve.set(evenement.eleveId, liste);
      }

      const joursOuvres = nombreJoursOuvres(du, au, parametres.joursClasse, parametres.feries);
      const eleves = inscriptions
        .map(({ eleve }) => ({
          eleveId: eleve.id,
          matricule: eleve.matricule,
          nom: eleve.nom,
          prenom: eleve.prenom,
          ...resumeAssiduite(parEleve.get(eleve.id) ?? [], joursOuvres),
        }))
        .sort(
          (a, b) =>
            b.absences - a.absences ||
            b.retards - a.retards ||
            a.nom.localeCompare(b.nom, 'fr') ||
            a.prenom.localeCompare(b.prenom, 'fr'),
        );

      const total = compterAssiduite(evenements);
      const tauxs = eleves.map((e) => e.tauxPresence).filter((v): v is number => v !== null);

      return {
        classe: { id: classe.id, nom: classe.nom },
        periode,
        du,
        au,
        joursOuvres,
        eleves,
        statistiques: {
          effectif: eleves.length,
          absences: total.absences,
          absencesJustifiees: total.absencesJustifiees,
          absencesNonJustifiees: total.absencesNonJustifiees,
          retards: total.retards,
          tauxPresence:
            tauxs.length > 0
              ? Math.round((tauxs.reduce((somme, v) => somme + v, 0) / tauxs.length) * 10) / 10
              : null,
        },
      };
    },
  );

  // ─── Dossier d'assiduité d'un élève (staff, parent, élève) ─────────────────
  app.get('/eleves/:eleveId', { preHandler: [app.requirePermission('presences.lire')] }, async (request) => {
    const auth = request.authUser!;
    const { eleveId } = parseOrThrow(z.object({ eleveId: z.string().min(1).max(60) }), request.params);
    const parametres = await chargerParametresEcole(app, auth.ecoleId);
    const query = parseOrThrow(presenceEleveQuerySchema, request.query);
    await verifierAccesEleve(app, auth, eleveId);

    const eleve = await app.prisma.eleve.findFirst({
      where: { id: eleveId, ecoleId: auth.ecoleId },
      select: {
        id: true,
        matricule: true,
        nom: true,
        prenom: true,
        inscriptions: {
          where: { anneeScolaire: { active: true } },
          orderBy: { dateEntree: 'desc' },
          take: 1,
          select: { statut: true, classe: { select: { id: true, nom: true } } },
        },
      },
    });
    if (!eleve) throw notFound('Élève introuvable.');

    let du: string | null = null;
    let au: string | null = null;
    let periode: { id: string; nom: string } | null = null;
    if (query.periodeId) {
      const trouvee = await app.prisma.periode.findFirst({
        where: { id: query.periodeId, ecoleId: auth.ecoleId },
        select: {
          id: true,
          nom: true,
          dateDebut: true,
          dateFin: true,
          anneeScolaire: { select: { dateDebut: true, dateFin: true } },
        },
      });
      if (!trouvee) throw notFound('Période introuvable.');
      periode = { id: trouvee.id, nom: trouvee.nom };
      du = isoDe(trouvee.dateDebut ?? trouvee.anneeScolaire.dateDebut);
      au = isoDe(trouvee.dateFin ?? trouvee.anneeScolaire.dateFin);
    } else {
      const annee = await app.prisma.anneeScolaire.findFirst({
        where: { ecoleId: auth.ecoleId, active: true },
        select: { dateDebut: true, dateFin: true },
      });
      if (annee) {
        du = isoDe(annee.dateDebut);
        au = isoDe(annee.dateFin);
      }
    }

    const evenementsBruts =
      du && au
        ? await app.prisma.presence.findMany({
            where: {
              ecoleId: auth.ecoleId,
              eleveId,
              date: { gte: dateOu(du), lte: dateOu(au) },
              statut: { in: ['absent', 'retard'] },
            },
            orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
            select: {
              id: true,
              date: true,
              statut: true,
              motif: true,
              justifie: true,
              creneau: {
                select: {
                  heureDebut: true,
                  heureFin: true,
                  matiere: { select: { code: true, nom: true } },
                },
              },
            },
          })
        : [];

    const evenements = evenementsBruts.map((e) => ({
      id: e.id,
      date: isoDe(e.date),
      statut: e.statut as StatutPresence,
      motif: e.motif,
      justifie: e.justifie,
      creneau: e.creneau
        ? { heureDebut: e.creneau.heureDebut, heureFin: e.creneau.heureFin, matiere: e.creneau.matiere }
        : null,
    }));
    const joursOuvres = du && au ? nombreJoursOuvres(du, au, parametres.joursClasse, parametres.feries) : 0;

    return {
      eleve: {
        id: eleve.id,
        matricule: eleve.matricule,
        nom: eleve.nom,
        prenom: eleve.prenom,
        statut: eleve.inscriptions[0]?.statut ?? null,
        classe: eleve.inscriptions[0]?.classe ?? null,
      },
      periode,
      du,
      au,
      resume: resumeAssiduite(
        evenements.map((e) => ({ statut: e.statut, justifie: e.justifie, date: e.date })),
        joursOuvres,
      ),
      evenements,
    };
  });

  // ─── Espace parent / élève : assiduité de l'année en cours ─────────────────
  app.get('/mes', { preHandler: [app.requirePermission('presences.lire')] }, async (request) => {
    const auth = request.authUser!;
    if (auth.role !== 'parent' && auth.role !== 'eleve') {
      throw forbidden('Réservé aux comptes parent et élève.');
    }

    const annee = await app.prisma.anneeScolaire.findFirst({
      where: { ecoleId: auth.ecoleId, active: true },
      select: { id: true, libelle: true, dateDebut: true, dateFin: true },
    });
    if (!annee) return { annee: null, eleves: [] };

    const parametres = await chargerParametresEcole(app, auth.ecoleId);
    const eleves = await elevesDuCompte(app, auth);
    const du = isoDe(annee.dateDebut);
    const au = isoDe(annee.dateFin);
    const joursOuvres = nombreJoursOuvres(du, au, parametres.joursClasse, parametres.feries);
    const ids = eleves.map((e) => e.id);

    const presences =
      ids.length > 0
        ? await app.prisma.presence.findMany({
            where: {
              ecoleId: auth.ecoleId,
              eleveId: { in: ids },
              date: { gte: dateOu(du), lte: dateOu(au) },
              statut: { in: ['absent', 'retard'] },
            },
            orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
            select: { eleveId: true, date: true, statut: true, motif: true, justifie: true },
          })
        : [];

    return {
      annee: { id: annee.id, libelle: annee.libelle },
      eleves: eleves.map((eleve) => {
        const siens = presences.filter((p) => p.eleveId === eleve.id);
        const evenements = siens.map(versEvenementPresence);
        return {
          ...eleve,
          ...resumeAssiduite(evenements, joursOuvres),
          dernieres: siens.slice(0, 5).map((p) => ({
            date: isoDe(p.date),
            statut: p.statut as StatutPresence,
            motif: p.motif,
            justifie: p.justifie,
          })),
        };
      }),
    };
  });
}
