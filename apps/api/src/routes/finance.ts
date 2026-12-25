/**
 * Routes Finance (P5) : situation des paiements, encaissements et reçus,
 * remises, frais et échéanciers par classe, situation des parents.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Prisma } from '@scolango/db';
import {
  annulerPaiementSchema,
  can,
  creerPaiementSchema,
  creerRemiseSchema,
  formatRecu,
  idParamSchema,
  modifierFraisSchema,
  modifierRemiseSchema,
  montantDu,
  montantFacture,
  paiementsQuerySchema,
  remisesQuerySchema,
  situationQuerySchema,
  solde,
  statutEcheance,
  statutSolde,
  tauxRecouvrement,
  totalPaye,
  type FraisEleve,
  type StatutSolde,
} from '@scolango/domain';
import { AppError, badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { journaliser } from '../lib/audit.js';
import { parseOrThrow } from '../lib/validation.js';
import { chargerParametresEcole } from '../lib/parametres.js';
import { genererRecuPdf, type RecuPaiement } from '../lib/pdf-recu.js';

const dateOu = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
const isoDe = (date: Date): string => date.toISOString().slice(0, 10);
const aujourdHui = (): string => new Date().toISOString().slice(0, 10);
const enNombre = (valeur: unknown): number => Number(valeur ?? 0);
const sansAccents = (texte: string): string =>
  texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Accès réservé au personnel (les comptes parent / élève passent par /mes). */
async function personnelFinance(request: FastifyRequest): Promise<void> {
  const utilisateur = request.authUser;
  if (!utilisateur) throw forbidden();
  if (
    utilisateur.role === 'parent' ||
    utilisateur.role === 'eleve' ||
    !can(utilisateur.role, 'finance.lire')
  ) {
    throw forbidden('Accès réservé au personnel de l’établissement.');
  }
}

async function chargerAnneeActive(
  app: FastifyInstance,
  ecoleId: string,
): Promise<{ id: string; libelle: string } | null> {
  return app.prisma.anneeScolaire.findFirst({
    where: { ecoleId, active: true },
    select: { id: true, libelle: true },
  });
}

async function chargerDevise(app: FastifyInstance, ecoleId: string): Promise<string> {
  const ecole = await app.prisma.ecole.findUnique({ where: { id: ecoleId }, select: { devise: true } });
  return ecole?.devise ?? 'XOF';
}

// ─── Situation financière par élève ─────────────────────────────────────────

interface LigneSituation {
  eleveId: string;
  matricule: string;
  nom: string;
  prenom: string;
  sexe: string;
  classe: { id: string; nom: string } | null;
  facture: number;
  remise: number;
  montantDu: number;
  paye: number;
  solde: number;
  statut: StatutSolde;
}

interface RemiseBrute {
  eleveId: string;
  type: string;
  valeur: unknown;
  actif: boolean;
}

function fraisDepuisClasse(
  fraisParClasse: Map<string, { montantInscription: number; montantScolarite: number }>,
  classeId: string,
  remises: readonly RemiseBrute[],
): FraisEleve {
  const frais = fraisParClasse.get(classeId);
  return {
    montantInscription: frais?.montantInscription ?? 0,
    montantScolarite: frais?.montantScolarite ?? 0,
    remises: remises.map((r) => ({
      type: r.type as 'montant' | 'pourcentage',
      valeur: enNombre(r.valeur),
      actif: r.actif,
    })),
  };
}

async function chargerSituation(
  app: FastifyInstance,
  ecoleId: string,
  anneeId: string,
): Promise<LigneSituation[]> {
  const [inscriptions, frais, remises, paiements] = await Promise.all([
    app.prisma.inscription.findMany({
      where: { ecoleId, anneeScolaireId: anneeId, statut: 'actif' },
      orderBy: [{ eleve: { nom: 'asc' } }, { eleve: { prenom: 'asc' } }],
      select: {
        eleveId: true,
        classeId: true,
        classe: { select: { id: true, nom: true } },
        eleve: { select: { id: true, matricule: true, nom: true, prenom: true, sexe: true } },
      },
    }),
    app.prisma.fraisScolaire.findMany({
      where: { ecoleId, anneeScolaireId: anneeId },
      select: { classeId: true, montantInscription: true, montantScolarite: true },
    }),
    app.prisma.remise.findMany({
      where: { ecoleId, anneeScolaireId: anneeId, actif: true },
      select: { eleveId: true, type: true, valeur: true, actif: true },
    }),
    app.prisma.paiement.findMany({
      where: { ecoleId, anneeScolaireId: anneeId, statut: 'valide' },
      select: { eleveId: true, montant: true, statut: true },
    }),
  ]);

  const fraisParClasse = new Map(
    frais.map((f) => [
      f.classeId,
      { montantInscription: enNombre(f.montantInscription), montantScolarite: enNombre(f.montantScolarite) },
    ]),
  );
  const remisesParEleve = new Map<string, RemiseBrute[]>();
  for (const r of remises) {
    const liste = remisesParEleve.get(r.eleveId) ?? [];
    liste.push(r);
    remisesParEleve.set(r.eleveId, liste);
  }
  const paiementsParEleve = new Map<string, Array<{ montant: number; statut: 'valide' | 'annule' }>>();
  for (const p of paiements) {
    const liste = paiementsParEleve.get(p.eleveId) ?? [];
    liste.push({ montant: enNombre(p.montant), statut: 'valide' });
    paiementsParEleve.set(p.eleveId, liste);
  }

  return inscriptions.map((ins) => {
    const fraisEleve = fraisDepuisClasse(fraisParClasse, ins.classeId, remisesParEleve.get(ins.eleveId) ?? []);
    const facture = montantFacture(fraisEleve);
    const du = montantDu(fraisEleve);
    const paiementsEleve = paiementsParEleve.get(ins.eleveId) ?? [];
    const paye = totalPaye(paiementsEleve);
    return {
      eleveId: ins.eleve.id,
      matricule: ins.eleve.matricule,
      nom: ins.eleve.nom,
      prenom: ins.eleve.prenom,
      sexe: ins.eleve.sexe,
      classe: ins.classe,
      facture,
      remise: facture - du,
      montantDu: du,
      paye,
      solde: solde(fraisEleve, paiementsEleve),
      statut: statutSolde(fraisEleve, paiementsEleve),
    };
  });
}

function statistiquesSituation(lignes: readonly LigneSituation[]) {
  let factureTotale = 0;
  let remisesTotales = 0;
  let montantDuTotal = 0;
  let encaisse = 0;
  let reste = 0;
  let impayes = 0;
  let partiels = 0;
  let soldes = 0;
  let tropPercus = 0;
  for (const ligne of lignes) {
    factureTotale += ligne.facture;
    remisesTotales += ligne.remise;
    montantDuTotal += ligne.montantDu;
    encaisse += ligne.paye;
    reste += Math.max(0, ligne.solde);
    if (ligne.statut === 'impaye') impayes += 1;
    else if (ligne.statut === 'partiel') partiels += 1;
    else if (ligne.statut === 'solde') soldes += 1;
    else tropPercus += 1;
  }
  return {
    effectif: lignes.length,
    factureTotale,
    remisesTotales,
    montantDuTotal,
    encaisse,
    reste,
    tauxRecouvrement: tauxRecouvrement(montantDuTotal, encaisse),
    impayes,
    partiels,
    soldes,
    tropPercus,
  };
}

// ─── Paiements : sélection et mise en forme ─────────────────────────────────

function selectPaiement(anneeId: string) {
  return {
    id: true,
    eleveId: true,
    montant: true,
    type: true,
    datePaiement: true,
    mode: true,
    reference: true,
    recuNumero: true,
    statut: true,
    annuleLe: true,
    motifAnnulation: true,
    createdAt: true,
    caissier: { select: { id: true, nom: true, prenom: true } },
    echeance: { select: { id: true, libelle: true } },
    eleve: {
      select: {
        id: true,
        nom: true,
        prenom: true,
        matricule: true,
        inscriptions: {
          where: { anneeScolaireId: anneeId },
          orderBy: { dateEntree: 'desc' as const },
          take: 1,
          select: { classe: { select: { id: true, nom: true } } },
        },
      },
    },
  };
}

interface PaiementCharge {
  id: string;
  eleveId: string;
  montant: unknown;
  type: string;
  datePaiement: Date;
  mode: string;
  reference: string | null;
  recuNumero: string;
  statut: string;
  annuleLe: Date | null;
  motifAnnulation: string | null;
  createdAt: Date;
  caissier: { id: string; nom: string; prenom: string } | null;
  echeance: { id: string; libelle: string } | null;
  eleve: {
    id: string;
    nom: string;
    prenom: string;
    matricule: string;
    inscriptions: Array<{ classe: { id: string; nom: string } }>;
  };
}

function versPaiement(p: PaiementCharge) {
  return {
    id: p.id,
    eleveId: p.eleveId,
    montant: enNombre(p.montant),
    type: p.type,
    datePaiement: isoDe(p.datePaiement),
    mode: p.mode,
    reference: p.reference,
    recuNumero: p.recuNumero,
    statut: p.statut,
    annuleLe: p.annuleLe ? p.annuleLe.toISOString() : null,
    motifAnnulation: p.motifAnnulation,
    createdAt: p.createdAt.toISOString(),
    caissier: p.caissier,
    echeance: p.echeance,
    eleve: { id: p.eleve.id, nom: p.eleve.nom, prenom: p.eleve.prenom, matricule: p.eleve.matricule },
    classe: p.eleve.inscriptions[0]?.classe ?? null,
  };
}

// ─── Remises : sélection et mise en forme ───────────────────────────────────

function selectRemise(anneeId: string) {
  return {
    id: true,
    eleveId: true,
    type: true,
    valeur: true,
    motif: true,
    actif: true,
    createdAt: true,
    autorisePar: { select: { nom: true, prenom: true } },
    eleve: {
      select: {
        id: true,
        nom: true,
        prenom: true,
        matricule: true,
        inscriptions: {
          where: { anneeScolaireId: anneeId },
          orderBy: { dateEntree: 'desc' as const },
          take: 1,
          select: { classe: { select: { id: true, nom: true } } },
        },
      },
    },
  };
}

interface RemiseCharge {
  id: string;
  eleveId: string;
  type: string;
  valeur: unknown;
  motif: string;
  actif: boolean;
  createdAt: Date;
  autorisePar: { nom: string; prenom: string } | null;
  eleve: {
    id: string;
    nom: string;
    prenom: string;
    matricule: string;
    inscriptions: Array<{ classe: { id: string; nom: string } }>;
  };
}

function versRemise(r: RemiseCharge) {
  return {
    id: r.id,
    eleveId: r.eleveId,
    type: r.type,
    valeur: enNombre(r.valeur),
    motif: r.motif,
    actif: r.actif,
    createdAt: r.createdAt.toISOString(),
    autorisePar: r.autorisePar,
    eleve: { id: r.eleve.id, nom: r.eleve.nom, prenom: r.eleve.prenom, matricule: r.eleve.matricule },
    classe: r.eleve.inscriptions[0]?.classe ?? null,
  };
}

const fichierSur = (texte: string): string =>
  texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();

export async function financeRoutes(app: FastifyInstance): Promise<void> {
  // ─── Situation des paiements (tableau par élève) ──────────────────────────
  app.get(
    '/situation',
    { preHandler: [app.requirePermission('finance.lire'), personnelFinance] },
    async (request) => {
      const auth = request.authUser!;
      const query = parseOrThrow(situationQuerySchema, request.query);
      const [annee, devise] = await Promise.all([
        chargerAnneeActive(app, auth.ecoleId),
        chargerDevise(app, auth.ecoleId),
      ]);
      if (!annee) {
        return {
          annee: null,
          devise,
          statistiques: statistiquesSituation([]),
          data: [],
          pagination: { page: query.page, pageSize: query.pageSize, total: 0, totalPages: 1 },
        };
      }

      const lignes = await chargerSituation(app, auth.ecoleId, annee.id);
      let filtrees = lignes;
      if (query.classeId) filtrees = filtrees.filter((l) => l.classe?.id === query.classeId);
      if (query.statut) filtrees = filtrees.filter((l) => l.statut === query.statut);
      if (query.recherche) {
        const q = sansAccents(query.recherche);
        filtrees = filtrees.filter((l) =>
          sansAccents(`${l.prenom} ${l.nom} ${l.matricule}`).includes(q),
        );
      }
      filtrees = [...filtrees].sort(
        (a, b) =>
          b.solde - a.solde ||
          a.nom.localeCompare(b.nom, 'fr') ||
          a.prenom.localeCompare(b.prenom, 'fr'),
      );

      const total = filtrees.length;
      const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
      const debut = (query.page - 1) * query.pageSize;
      return {
        annee,
        devise,
        statistiques: statistiquesSituation(filtrees),
        data: filtrees.slice(debut, debut + query.pageSize),
        pagination: { page: query.page, pageSize: query.pageSize, total, totalPages },
      };
    },
  );

  // ─── Dossier financier d'un élève ─────────────────────────────────────────
  app.get(
    '/eleves/:eleveId',
    { preHandler: [app.requirePermission('finance.lire'), personnelFinance] },
    async (request) => {
      const auth = request.authUser!;
      const { eleveId } = parseOrThrow(z.object({ eleveId: z.string().min(1) }), request.params);
      const annee = await chargerAnneeActive(app, auth.ecoleId);
      if (!annee) throw notFound('Aucune année scolaire active.');

      const inscription = await app.prisma.inscription.findFirst({
        where: { ecoleId: auth.ecoleId, eleveId, anneeScolaireId: annee.id },
        orderBy: { dateEntree: 'desc' },
        select: {
          statut: true,
          classe: { select: { id: true, nom: true } },
          eleve: {
            select: { id: true, matricule: true, nom: true, prenom: true, sexe: true, dateNaissance: true },
          },
        },
      });
      if (!inscription) throw notFound('Élève introuvable ou non inscrit sur l’année en cours.');

      const [frais, remises, paiements, devise] = await Promise.all([
        app.prisma.fraisScolaire.findUnique({
          where: { classeId_anneeScolaireId: { classeId: inscription.classe.id, anneeScolaireId: annee.id } },
          select: {
            montantInscription: true,
            montantScolarite: true,
            echeances: {
              orderBy: { ordre: 'asc' },
              select: { id: true, libelle: true, montant: true, dateLimite: true, ordre: true },
            },
          },
        }),
        app.prisma.remise.findMany({
          where: { ecoleId: auth.ecoleId, eleveId, anneeScolaireId: annee.id },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            type: true,
            valeur: true,
            motif: true,
            actif: true,
            createdAt: true,
            autorisePar: { select: { nom: true, prenom: true } },
          },
        }),
        app.prisma.paiement.findMany({
          where: { ecoleId: auth.ecoleId, eleveId, anneeScolaireId: annee.id },
          orderBy: [{ datePaiement: 'desc' }, { createdAt: 'desc' }],
          select: selectPaiement(annee.id),
        }),
        chargerDevise(app, auth.ecoleId),
      ]);

      const fraisEleve: FraisEleve = {
        montantInscription: enNombre(frais?.montantInscription),
        montantScolarite: enNombre(frais?.montantScolarite),
        remises: remises.map((r) => ({
          type: r.type as 'montant' | 'pourcentage',
          valeur: enNombre(r.valeur),
          actif: r.actif,
        })),
      };
      const facture = montantFacture(fraisEleve);
      const du = montantDu(fraisEleve);
      const paiementsDomaine = paiements.map((p) => ({
        montant: enNombre(p.montant),
        statut: (p.statut === 'annule' ? 'annule' : 'valide') as 'valide' | 'annule',
      }));
      const paye = totalPaye(paiementsDomaine);
      const soldeEleve = solde(fraisEleve, paiementsDomaine);

      const echeances = (frais?.echeances ?? []).map((e) => {
        const payeEcheance = paiements
          .filter((p) => p.statut === 'valide' && p.echeance?.id === e.id)
          .reduce((somme, p) => somme + enNombre(p.montant), 0);
        const montant = enNombre(e.montant);
        const dateLimite = isoDe(e.dateLimite);
        return {
          id: e.id,
          libelle: e.libelle,
          montant,
          dateLimite,
          ordre: e.ordre,
          paye: payeEcheance,
          statut: statutEcheance({ montant, dateLimite }, payeEcheance, aujourdHui()),
        };
      });

      return {
        annee,
        devise,
        eleve: {
          id: inscription.eleve.id,
          matricule: inscription.eleve.matricule,
          nom: inscription.eleve.nom,
          prenom: inscription.eleve.prenom,
          sexe: inscription.eleve.sexe,
          dateNaissance: isoDe(inscription.eleve.dateNaissance),
          statutInscription: inscription.statut,
          classe: inscription.classe,
        },
        frais: {
          montantInscription: fraisEleve.montantInscription,
          montantScolarite: fraisEleve.montantScolarite,
          facture,
          remiseTotale: facture - du,
          montantDu: du,
        },
        remises: remises.map((r) => ({
          id: r.id,
          type: r.type,
          valeur: enNombre(r.valeur),
          motif: r.motif,
          actif: r.actif,
          createdAt: r.createdAt.toISOString(),
          autorisePar: r.autorisePar,
        })),
        echeances,
        paiements: paiements.map(versPaiement),
        resume: { facture, remiseTotale: facture - du, montantDu: du, paye, solde: soldeEleve, statut: statutSolde(fraisEleve, paiementsDomaine) },
      };
    },
  );

  // ─── Encaisser un paiement ────────────────────────────────────────────────
  app.post(
    '/paiements',
    { preHandler: [app.requirePermission('finance.encaisser')] },
    async (request, reply) => {
      const auth = request.authUser!;
      const input = parseOrThrow(creerPaiementSchema, request.body);
      const annee = await chargerAnneeActive(app, auth.ecoleId);
      if (!annee) throw notFound('Aucune année scolaire active.');

      const eleve = await app.prisma.eleve.findFirst({
        where: { id: input.eleveId, ecoleId: auth.ecoleId },
        select: { id: true, nom: true, prenom: true },
      });
      if (!eleve) throw notFound('Élève introuvable.');

      const inscription = await app.prisma.inscription.findFirst({
        where: { ecoleId: auth.ecoleId, eleveId: eleve.id, anneeScolaireId: annee.id, statut: 'actif' },
        select: { classeId: true },
      });
      if (!inscription) {
        throw badRequest('ELEVE_NON_INSCRIT', 'Cet élève n’a pas d’inscription active sur l’année scolaire en cours.');
      }

      // Rejeu d'une requête déjà traitée : on renvoie le paiement existant.
      const select = selectPaiement(annee.id);
      if (input.cleIdempotence) {
        const existant = await app.prisma.paiement.findFirst({
          where: { ecoleId: auth.ecoleId, cleIdempotence: input.cleIdempotence },
          select,
        });
        if (existant) return reply.code(200).send({ ...versPaiement(existant), dejaEnregistre: true });
      }

      let echeance: { id: string; libelle: string } | null = null;
      if (input.echeanceId) {
        echeance = await app.prisma.echeance.findFirst({
          where: {
            id: input.echeanceId,
            ecoleId: auth.ecoleId,
            fraisScolaire: { classeId: inscription.classeId, anneeScolaireId: annee.id },
          },
          select: { id: true, libelle: true },
        });
        if (!echeance) throw badRequest('ECHEANCE_INVALIDE', 'Cette échéance n’appartient pas à la classe de l’élève.');
      }

      const anneePaiement = Number(input.datePaiement.slice(0, 4));
      const cleSequence = `RECU:${anneePaiement}`;
      const parametres = await chargerParametresEcole(app, auth.ecoleId);
      let cree: PaiementCharge;
      try {
        cree = await app.prisma.$transaction(async (tx) => {
          const sequence = await tx.sequence.upsert({
            where: { ecoleId_cle: { ecoleId: auth.ecoleId, cle: cleSequence } },
            create: { ecoleId: auth.ecoleId, cle: cleSequence, valeur: 1 },
            update: { valeur: { increment: 1 } },
          });
          const recuNumero = formatRecu(anneePaiement, sequence.valeur, parametres.prefixes.recu);
          return tx.paiement.create({
            data: {
              ecoleId: auth.ecoleId,
              eleveId: eleve.id,
              anneeScolaireId: annee.id,
              montant: input.montant,
              type: input.type,
              datePaiement: dateOu(input.datePaiement),
              mode: input.mode,
              reference: input.reference?.trim() ? input.reference.trim() : null,
              recuNumero,
              caissierId: auth.id,
              echeanceId: echeance?.id ?? null,
              cleIdempotence: input.cleIdempotence ?? null,
            },
            select,
          });
        });
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code === 'P2002' && input.cleIdempotence) {
          const existant = await app.prisma.paiement.findFirst({
            where: { ecoleId: auth.ecoleId, cleIdempotence: input.cleIdempotence },
            select,
          });
          if (existant) return reply.code(200).send({ ...versPaiement(existant), dejaEnregistre: true });
        }
        throw err;
      }

      await journaliser(app, {
        action: 'finance.paiement',
        entite: 'Paiement',
        entiteId: cree.id,
        apres: {
          eleve: `${eleve.prenom} ${eleve.nom}`,
          montant: cree.montant,
          type: cree.type,
          mode: cree.mode,
          recuNumero: cree.recuNumero,
          echeance: echeance?.libelle ?? null,
        },
        utilisateur: auth,
        ip: request.ip,
      });

      return reply.code(201).send(versPaiement(cree));
    },
  );

  // ─── Annuler un paiement (écriture inverse, jamais de suppression) ────────
  app.post(
    '/paiements/:id/annuler',
    { preHandler: [app.requirePermission('finance.encaisser')] },
    async (request) => {
      const auth = request.authUser!;
      const { id } = parseOrThrow(idParamSchema, request.params);
      const input = parseOrThrow(annulerPaiementSchema, request.body);

      const existant = await app.prisma.paiement.findFirst({
        where: { id, ecoleId: auth.ecoleId },
        select: { id: true, statut: true, recuNumero: true, montant: true, eleveId: true, anneeScolaireId: true },
      });
      if (!existant) throw notFound('Paiement introuvable.');
      if (existant.statut === 'annule') throw conflict('Ce paiement est déjà annulé.');

      const maj = await app.prisma.paiement.update({
        where: { id },
        data: {
          statut: 'annule',
          annuleLe: new Date(),
          annuleParId: auth.id,
          motifAnnulation: input.motif,
        },
        select: selectPaiement(existant.anneeScolaireId),
      });

      await journaliser(app, {
        action: 'finance.annulation',
        entite: 'Paiement',
        entiteId: id,
        avant: { statut: 'valide', recuNumero: existant.recuNumero, montant: enNombre(existant.montant) },
        apres: { statut: 'annule', motif: input.motif },
        utilisateur: auth,
        ip: request.ip,
      });

      return versPaiement(maj);
    },
  );

  // ─── Journal des encaissements ────────────────────────────────────────────
  app.get(
    '/paiements',
    { preHandler: [app.requirePermission('finance.lire'), personnelFinance] },
    async (request) => {
      const auth = request.authUser!;
      const query = parseOrThrow(paiementsQuerySchema, request.query);
      const [annee, devise] = await Promise.all([
        chargerAnneeActive(app, auth.ecoleId),
        chargerDevise(app, auth.ecoleId),
      ]);
      if (!annee) {
        return {
          annee: null,
          devise,
          data: [],
          pagination: { page: query.page, pageSize: query.pageSize, total: 0, totalPages: 1 },
          statistiques: { total: 0, encaisse: 0, nbEncaisse: 0, nbAnnules: 0 },
        };
      }

      const conditions: Prisma.PaiementWhereInput[] = [
        { ecoleId: auth.ecoleId, anneeScolaireId: annee.id },
      ];
      if (query.mode) conditions.push({ mode: query.mode });
      if (query.statut) conditions.push({ statut: query.statut });
      if (query.dateDu) conditions.push({ datePaiement: { gte: dateOu(query.dateDu) } });
      if (query.dateAu) conditions.push({ datePaiement: { lte: dateOu(query.dateAu) } });
      if (query.classeId) {
        conditions.push({
          eleve: { inscriptions: { some: { classeId: query.classeId, anneeScolaireId: annee.id } } },
        });
      }
      if (query.recherche) {
        const q = query.recherche;
        conditions.push({
          OR: [
            { recuNumero: { contains: q, mode: 'insensitive' } },
            { reference: { contains: q, mode: 'insensitive' } },
            { eleve: { nom: { contains: q, mode: 'insensitive' } } },
            { eleve: { prenom: { contains: q, mode: 'insensitive' } } },
            { eleve: { matricule: { contains: q, mode: 'insensitive' } } },
          ],
        });
      }
      const where: Prisma.PaiementWhereInput = { AND: conditions };
      const whereValide: Prisma.PaiementWhereInput = { AND: [...conditions, { statut: 'valide' }] };
      const whereAnnule: Prisma.PaiementWhereInput = { AND: [...conditions, { statut: 'annule' }] };

      const [total, paiements, sommeValide, nbValides, nbAnnules] = await Promise.all([
        app.prisma.paiement.count({ where }),
        app.prisma.paiement.findMany({
          where,
          orderBy: [{ datePaiement: 'desc' }, { createdAt: 'desc' }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          select: selectPaiement(annee.id),
        }),
        app.prisma.paiement.aggregate({ where: whereValide, _sum: { montant: true } }),
        app.prisma.paiement.count({ where: whereValide }),
        app.prisma.paiement.count({ where: whereAnnule }),
      ]);

      return {
        annee,
        devise,
        data: paiements.map(versPaiement),
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
        },
        statistiques: {
          total,
          encaisse: enNombre(sommeValide._sum.montant),
          nbEncaisse: nbValides,
          nbAnnules,
        },
      };
    },
  );

  // ─── Reçu de paiement en PDF ──────────────────────────────────────────────
  app.get(
    '/paiements/:id/recu',
    { preHandler: [app.requirePermission('finance.lire')] },
    async (request, reply) => {
      const auth = request.authUser!;
      const { id } = parseOrThrow(idParamSchema, request.params);

      const paiement = await app.prisma.paiement.findFirst({
        where: { id, ecoleId: auth.ecoleId },
        select: {
          recuNumero: true,
          datePaiement: true,
          montant: true,
          type: true,
          mode: true,
          reference: true,
          statut: true,
          annuleLe: true,
          motifAnnulation: true,
          anneeScolaireId: true,
          caissier: { select: { nom: true, prenom: true } },
          echeance: { select: { libelle: true } },
          eleve: {
            select: {
              id: true,
              nom: true,
              prenom: true,
              matricule: true,
              utilisateurId: true,
              tuteurs: { select: { tuteur: { select: { utilisateurId: true } } } },
            },
          },
          anneeScolaire: { select: { libelle: true } },
        },
      });
      if (!paiement) throw notFound('Paiement introuvable.');

      // Un parent (ou un élève) ne télécharge que les reçus de ses propres enfants.
      if (auth.role === 'parent' || auth.role === 'eleve') {
        const autorise =
          paiement.eleve.utilisateurId === auth.id ||
          paiement.eleve.tuteurs.some((lien) => lien.tuteur.utilisateurId === auth.id);
        if (!autorise) throw forbidden('Reçu limité à vos propres paiements.');
      }

      const [ecole, inscription] = await Promise.all([
        app.prisma.ecole.findUniqueOrThrow({
          where: { id: auth.ecoleId },
          select: { nom: true, adresse: true, ville: true, pays: true, telephone: true, email: true, devise: true },
        }),
        app.prisma.inscription.findFirst({
          where: { ecoleId: auth.ecoleId, eleveId: paiement.eleve.id, anneeScolaireId: paiement.anneeScolaireId },
          orderBy: { dateEntree: 'desc' },
          select: { classe: { select: { nom: true } } },
        }),
      ]);

      const recu: RecuPaiement = {
        ecole,
        annee: paiement.anneeScolaire,
        eleve: {
          nom: paiement.eleve.nom,
          prenom: paiement.eleve.prenom,
          matricule: paiement.eleve.matricule,
          classe: inscription?.classe.nom ?? null,
        },
        paiement: {
          recuNumero: paiement.recuNumero,
          datePaiement: isoDe(paiement.datePaiement),
          montant: enNombre(paiement.montant),
          type: paiement.type,
          mode: paiement.mode,
          reference: paiement.reference,
          statut: paiement.statut,
          annuleLe: paiement.annuleLe ? isoDe(paiement.annuleLe) : null,
          motifAnnulation: paiement.motifAnnulation,
          echeanceLibelle: paiement.echeance?.libelle ?? null,
          caissier: paiement.caissier ? { prenom: paiement.caissier.prenom, nom: paiement.caissier.nom } : null,
        },
      };
      const pdf = await genererRecuPdf(recu);
      const fichier = `recu-${fichierSur(paiement.recuNumero)}.pdf`;
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="${fichier}"`)
        .header('Cache-Control', 'no-store')
        .send(pdf);
    },
  );

  // ─── Remises : liste, création, modification (désactivation douce) ────────
  app.get(
    '/remises',
    { preHandler: [app.requirePermission('finance.lire'), personnelFinance] },
    async (request) => {
      const auth = request.authUser!;
      const query = parseOrThrow(remisesQuerySchema, request.query);
      const annee = await chargerAnneeActive(app, auth.ecoleId);
      if (!annee) return { annee: null, data: [] };

      const where: Prisma.RemiseWhereInput = { ecoleId: auth.ecoleId, anneeScolaireId: annee.id };
      if (query.eleveId) where.eleveId = query.eleveId;
      if (query.actif === 'true') where.actif = true;
      if (query.actif === 'false') where.actif = false;
      if (query.classeId) {
        where.eleve = { inscriptions: { some: { classeId: query.classeId, anneeScolaireId: annee.id } } };
      }

      const remises = await app.prisma.remise.findMany({
        where,
        orderBy: [{ actif: 'desc' }, { createdAt: 'desc' }],
        select: selectRemise(annee.id),
      });
      return { annee, data: remises.map(versRemise) };
    },
  );

  app.post(
    '/remises',
    { preHandler: [app.requirePermission('finance.gerer')] },
    async (request, reply) => {
      const auth = request.authUser!;
      const input = parseOrThrow(creerRemiseSchema, request.body);
      const annee = await chargerAnneeActive(app, auth.ecoleId);
      if (!annee) throw notFound('Aucune année scolaire active.');

      const eleve = await app.prisma.eleve.findFirst({
        where: { id: input.eleveId, ecoleId: auth.ecoleId },
        select: { id: true, nom: true, prenom: true },
      });
      if (!eleve) throw notFound('Élève introuvable.');

      const cree = await app.prisma.remise.create({
        data: {
          ecoleId: auth.ecoleId,
          eleveId: eleve.id,
          anneeScolaireId: annee.id,
          type: input.type,
          valeur: input.valeur,
          motif: input.motif,
          autoriseParId: auth.id,
        },
        select: selectRemise(annee.id),
      });

      await journaliser(app, {
        action: 'finance.remise.creer',
        entite: 'Remise',
        entiteId: cree.id,
        apres: { eleve: `${eleve.prenom} ${eleve.nom}`, type: cree.type, valeur: enNombre(cree.valeur), motif: cree.motif },
        utilisateur: auth,
        ip: request.ip,
      });

      return reply.code(201).send(versRemise(cree));
    },
  );

  app.patch(
    '/remises/:id',
    { preHandler: [app.requirePermission('finance.gerer')] },
    async (request) => {
      const auth = request.authUser!;
      const { id } = parseOrThrow(idParamSchema, request.params);
      const input = parseOrThrow(modifierRemiseSchema, request.body);

      const existante = await app.prisma.remise.findFirst({
        where: { id, ecoleId: auth.ecoleId },
        select: { id: true, type: true, valeur: true, motif: true, actif: true, anneeScolaireId: true },
      });
      if (!existante) throw notFound('Remise introuvable.');
      if (input.valeur !== undefined && existante.type === 'pourcentage' && input.valeur > 100) {
        throw badRequest('REMISE_INVALIDE', 'Un pourcentage ne peut pas dépasser 100.');
      }

      const donnees: Prisma.RemiseUpdateInput = {};
      if (input.actif !== undefined) donnees.actif = input.actif;
      if (input.valeur !== undefined) donnees.valeur = input.valeur;
      if (input.motif !== undefined) donnees.motif = input.motif;

      const maj = await app.prisma.remise.update({
        where: { id },
        data: donnees,
        select: selectRemise(existante.anneeScolaireId),
      });

      await journaliser(app, {
        action: 'finance.remise.modifier',
        entite: 'Remise',
        entiteId: id,
        avant: { actif: existante.actif, valeur: enNombre(existante.valeur), motif: existante.motif },
        apres: { actif: maj.actif, valeur: enNombre(maj.valeur), motif: maj.motif },
        utilisateur: auth,
        ip: request.ip,
      });

      return versRemise(maj);
    },
  );

  // ─── Frais et échéanciers par classe ──────────────────────────────────────
  app.get(
    '/frais',
    { preHandler: [app.requirePermission('finance.lire'), personnelFinance] },
    async (request) => {
      const auth = request.authUser!;
      const [annee, devise] = await Promise.all([
        chargerAnneeActive(app, auth.ecoleId),
        chargerDevise(app, auth.ecoleId),
      ]);
      if (!annee) return { annee: null, devise, classes: [] };

      const [classes, fraisList, echeances, effectifs, paiementsParEcheance] = await Promise.all([
        app.prisma.classe.findMany({
          where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id },
          orderBy: [{ niveau: { ordre: 'asc' } }, { nom: 'asc' }],
          select: {
            id: true,
            nom: true,
            niveau: { select: { id: true, libelle: true } },
            serie: { select: { code: true } },
          },
        }),
        app.prisma.fraisScolaire.findMany({
          where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id },
          select: { id: true, classeId: true, montantInscription: true, montantScolarite: true },
        }),
        app.prisma.echeance.findMany({
          where: { ecoleId: auth.ecoleId, fraisScolaire: { anneeScolaireId: annee.id } },
          orderBy: [{ ordre: 'asc' }],
          select: { id: true, fraisScolaireId: true, libelle: true, montant: true, dateLimite: true, ordre: true },
        }),
        app.prisma.inscription.groupBy({
          by: ['classeId'],
          where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id, statut: 'actif' },
          _count: { _all: true },
        }),
        app.prisma.paiement.groupBy({
          by: ['echeanceId'],
          where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id, statut: 'valide', echeanceId: { not: null } },
          _sum: { montant: true },
        }),
      ]);

      const fraisParClasse = new Map(fraisList.map((f) => [f.classeId, f]));
      const echeancesParFrais = new Map<string, typeof echeances>();
      for (const e of echeances) {
        const liste = echeancesParFrais.get(e.fraisScolaireId) ?? [];
        liste.push(e);
        echeancesParFrais.set(e.fraisScolaireId, liste);
      }
      const payeParEcheance = new Map<string, number>();
      for (const groupe of paiementsParEcheance) {
        if (groupe.echeanceId) payeParEcheance.set(groupe.echeanceId, enNombre(groupe._sum.montant));
      }
      const effectifsParClasse = new Map(effectifs.map((g) => [g.classeId, g._count._all]));
      const jour = aujourdHui();

      return {
        annee,
        devise,
        classes: classes.map((classe) => {
          const frais = fraisParClasse.get(classe.id) ?? null;
          return {
            id: classe.id,
            nom: classe.nom,
            niveau: classe.niveau,
            serie: classe.serie,
            effectif: effectifsParClasse.get(classe.id) ?? 0,
            frais: frais
              ? {
                  id: frais.id,
                  montantInscription: enNombre(frais.montantInscription),
                  montantScolarite: enNombre(frais.montantScolarite),
                  facture: enNombre(frais.montantInscription) + enNombre(frais.montantScolarite),
                }
              : null,
            echeances: (frais ? (echeancesParFrais.get(frais.id) ?? []) : []).map((e) => {
              const montant = enNombre(e.montant);
              const dateLimite = isoDe(e.dateLimite);
              const paye = payeParEcheance.get(e.id) ?? 0;
              return {
                id: e.id,
                libelle: e.libelle,
                montant,
                dateLimite,
                ordre: e.ordre,
                paye,
                statut: statutEcheance({ montant, dateLimite }, paye, jour),
              };
            }),
          };
        }),
      };
    },
  );

  app.put(
    '/frais/:id',
    { preHandler: [app.requirePermission('finance.gerer')] },
    async (request) => {
      const auth = request.authUser!;
      const { id: classeId } = parseOrThrow(idParamSchema, request.params);
      const input = parseOrThrow(modifierFraisSchema, request.body);
      const annee = await chargerAnneeActive(app, auth.ecoleId);
      if (!annee) throw notFound('Aucune année scolaire active.');

      const classe = await app.prisma.classe.findFirst({
        where: { id: classeId, ecoleId: auth.ecoleId, anneeScolaireId: annee.id },
        select: { id: true, nom: true },
      });
      if (!classe) throw notFound('Classe introuvable pour l’année en cours.');

      const existant = await app.prisma.fraisScolaire.findUnique({
        where: { classeId_anneeScolaireId: { classeId: classe.id, anneeScolaireId: annee.id } },
        select: {
          id: true,
          montantInscription: true,
          montantScolarite: true,
          echeances: {
            orderBy: { ordre: 'asc' },
            select: { id: true, ordre: true, libelle: true, _count: { select: { paiements: true } } },
          },
        },
      });
      const echeancesActuelles = existant?.echeances ?? [];

      if (input.echeances) {
        const nbSouhaite = input.echeances.length;
        const bloquee = echeancesActuelles.find((e) => e.ordre > nbSouhaite && e._count.paiements > 0);
        if (bloquee) {
          throw new AppError(
            409,
            'ECHEANCE_UTILISEE',
            `L’échéance « ${bloquee.libelle} » porte déjà des paiements et ne peut pas être supprimée.`,
          );
        }
      }

      const resultat = await app.prisma.$transaction(async (tx) => {
        const frais = await tx.fraisScolaire.upsert({
          where: { classeId_anneeScolaireId: { classeId: classe.id, anneeScolaireId: annee.id } },
          create: {
            ecoleId: auth.ecoleId,
            classeId: classe.id,
            anneeScolaireId: annee.id,
            montantInscription: input.montantInscription,
            montantScolarite: input.montantScolarite,
          },
          update: {
            montantInscription: input.montantInscription,
            montantScolarite: input.montantScolarite,
          },
          select: { id: true },
        });

        if (input.echeances) {
          const existantes = await tx.echeance.findMany({
            where: { fraisScolaireId: frais.id },
            select: { id: true, ordre: true },
          });
          const parOrdre = new Map(existantes.map((e) => [e.ordre, e.id]));
          const ordresVoulus = new Set(input.echeances.map((_, index) => index + 1));
          const aSupprimer = existantes.filter((e) => !ordresVoulus.has(e.ordre)).map((e) => e.id);
          if (aSupprimer.length > 0) {
            await tx.echeance.deleteMany({ where: { id: { in: aSupprimer } } });
          }
          for (const [index, echeance] of input.echeances.entries()) {
            const ordre = index + 1;
            const idExistant = parOrdre.get(ordre);
            if (idExistant) {
              await tx.echeance.update({
                where: { id: idExistant },
                data: { libelle: echeance.libelle, montant: echeance.montant, dateLimite: dateOu(echeance.dateLimite) },
              });
            } else {
              await tx.echeance.create({
                data: {
                  ecoleId: auth.ecoleId,
                  fraisScolaireId: frais.id,
                  libelle: echeance.libelle,
                  montant: echeance.montant,
                  dateLimite: dateOu(echeance.dateLimite),
                  ordre,
                },
              });
            }
          }
        }

        return tx.echeance.findMany({
          where: { fraisScolaireId: frais.id },
          orderBy: { ordre: 'asc' },
          select: { id: true, libelle: true, montant: true, dateLimite: true, ordre: true },
        });
      });

      await journaliser(app, {
        action: 'finance.frais.modifier',
        entite: 'FraisScolaire',
        entiteId: existant?.id ?? classe.id,
        avant: existant
          ? {
              montantInscription: enNombre(existant.montantInscription),
              montantScolarite: enNombre(existant.montantScolarite),
              echeances: existant.echeances.length,
            }
          : null,
        apres: {
          classe: classe.nom,
          montantInscription: input.montantInscription,
          montantScolarite: input.montantScolarite,
          echeances: resultat.length,
        },
        utilisateur: auth,
        ip: request.ip,
      });

      const payeParEcheance = new Map<string, number>();
      if (resultat.length > 0) {
        const groupes = await app.prisma.paiement.groupBy({
          by: ['echeanceId'],
          where: { ecoleId: auth.ecoleId, statut: 'valide', echeanceId: { in: resultat.map((e) => e.id) } },
          _sum: { montant: true },
        });
        for (const groupe of groupes) {
          if (groupe.echeanceId) payeParEcheance.set(groupe.echeanceId, enNombre(groupe._sum.montant));
        }
      }
      const jour = aujourdHui();

      return {
        classeId: classe.id,
        frais: {
          montantInscription: input.montantInscription,
          montantScolarite: input.montantScolarite,
          facture: input.montantInscription + input.montantScolarite,
        },
        echeances: resultat.map((e) => {
          const montant = enNombre(e.montant);
          const dateLimite = isoDe(e.dateLimite);
          const paye = payeParEcheance.get(e.id) ?? 0;
          return {
            id: e.id,
            libelle: e.libelle,
            montant,
            dateLimite,
            ordre: e.ordre,
            paye,
            statut: statutEcheance({ montant, dateLimite }, paye, jour),
          };
        }),
      };
    },
  );

  // ─── Situation financière des enfants d'un parent ─────────────────────────
  app.get(
    '/mes',
    { preHandler: [app.requirePermission('finance.lire')] },
    async (request) => {
      const auth = request.authUser!;
      if (auth.role !== 'parent') throw forbidden('Réservé aux comptes parent.');
      const [annee, devise] = await Promise.all([
        chargerAnneeActive(app, auth.ecoleId),
        chargerDevise(app, auth.ecoleId),
      ]);
      if (!annee) return { annee: null, devise, eleves: [] };

      const enfants = await app.prisma.eleve.findMany({
        where: {
          ecoleId: auth.ecoleId,
          tuteurs: { some: { tuteur: { utilisateurId: auth.id } } },
        },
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
            select: { statut: true, classe: { select: { id: true, nom: true } } },
          },
        },
      });
      const avecInscription = enfants.filter((e) => e.inscriptions.length > 0);
      const ids = avecInscription.map((e) => e.id);
      if (ids.length === 0) return { annee, devise, eleves: [] };

      const [fraisList, echeances, remises, paiements] = await Promise.all([
        app.prisma.fraisScolaire.findMany({
          where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id },
          select: { classeId: true, montantInscription: true, montantScolarite: true },
        }),
        app.prisma.echeance.findMany({
          where: { ecoleId: auth.ecoleId, fraisScolaire: { anneeScolaireId: annee.id } },
          orderBy: { ordre: 'asc' },
          select: { id: true, libelle: true, montant: true, dateLimite: true, ordre: true, fraisScolaire: { select: { classeId: true } } },
        }),
        app.prisma.remise.findMany({
          where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id, eleveId: { in: ids } },
          select: { eleveId: true, type: true, valeur: true, actif: true },
        }),
        app.prisma.paiement.findMany({
          where: { ecoleId: auth.ecoleId, anneeScolaireId: annee.id, eleveId: { in: ids } },
          orderBy: [{ datePaiement: 'desc' }, { createdAt: 'desc' }],
          select: {
            id: true,
            eleveId: true,
            montant: true,
            type: true,
            datePaiement: true,
            mode: true,
            recuNumero: true,
            statut: true,
            echeance: { select: { id: true, libelle: true } },
          },
        }),
      ]);

      const fraisParClasse = new Map(
        fraisList.map((f) => [
          f.classeId,
          { montantInscription: enNombre(f.montantInscription), montantScolarite: enNombre(f.montantScolarite) },
        ]),
      );
      const echeancesParClasse = new Map<string, typeof echeances>();
      for (const e of echeances) {
        const liste = echeancesParClasse.get(e.fraisScolaire.classeId) ?? [];
        liste.push(e);
        echeancesParClasse.set(e.fraisScolaire.classeId, liste);
      }
      const jour = aujourdHui();

      const eleves = avecInscription.map((enfant) => {
        const inscription = enfant.inscriptions[0]!;
        const classe = inscription.classe;
        const remisesEnfant = remises.filter((r) => r.eleveId === enfant.id);
        const fraisEleve = fraisDepuisClasse(fraisParClasse, classe.id, remisesEnfant);
        const facture = montantFacture(fraisEleve);
        const du = montantDu(fraisEleve);
        const paiementsEnfant = paiements.filter((p) => p.eleveId === enfant.id);
        const paiementsDomaine = paiementsEnfant.map((p) => ({
          montant: enNombre(p.montant),
          statut: (p.statut === 'annule' ? 'annule' : 'valide') as 'valide' | 'annule',
        }));
        const paye = totalPaye(paiementsDomaine);
        const echeancesEnfant = (echeancesParClasse.get(classe.id) ?? []).map((e) => {
          const payeEcheance = paiementsEnfant
            .filter((p) => p.statut === 'valide' && p.echeance?.id === e.id)
            .reduce((somme, p) => somme + enNombre(p.montant), 0);
          const montant = enNombre(e.montant);
          const dateLimite = isoDe(e.dateLimite);
          return {
            id: e.id,
            libelle: e.libelle,
            montant,
            dateLimite,
            ordre: e.ordre,
            paye: payeEcheance,
            statut: statutEcheance({ montant, dateLimite }, payeEcheance, jour),
          };
        });
        return {
          eleveId: enfant.id,
          matricule: enfant.matricule,
          nom: enfant.nom,
          prenom: enfant.prenom,
          classe,
          statutInscription: inscription.statut,
          resume: {
            facture,
            remiseTotale: facture - du,
            montantDu: du,
            paye,
            solde: solde(fraisEleve, paiementsDomaine),
            statut: statutSolde(fraisEleve, paiementsDomaine),
          },
          echeances: echeancesEnfant,
          derniersPaiements: paiementsEnfant.slice(0, 6).map((p) => ({
            id: p.id,
            montant: enNombre(p.montant),
            type: p.type,
            datePaiement: isoDe(p.datePaiement),
            mode: p.mode,
            recuNumero: p.recuNumero,
            statut: p.statut,
            echeance: p.echeance,
          })),
        };
      });

      return { annee, devise, eleves };
    },
  );
}
