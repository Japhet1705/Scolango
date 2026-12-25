/**
 * Schémas Zod partagés entre l'API et le front.
 * Toute entrée externe (corps, paramètres de requête) passe par l'un d'eux.
 */
import { z } from 'zod';
import { ROLES } from './rbac.js';
import { NOTE_MAX, NOTE_MIN, NOTE_TYPES } from './notes.js';
import {
  HEURE_REGEX,
  JOURS_SEMAINE,
  STATUTS_PRESENCE,
  TYPES_EVENEMENT_DISCIPLINE,
} from './vie-scolaire.js';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Adresse e-mail invalide.')
  .max(160, 'Adresse e-mail trop longue.');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(8, 'Mot de passe trop court.').max(200, 'Mot de passe trop long.'),
  ecoleSlug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{2,60}$/, 'Code établissement invalide.')
    .optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const elevesQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  classeId: z.string().min(1).max(60).optional(),
  anneeScolaireId: z.string().min(1).max(60).optional(),
  statut: z.enum(['actif', 'transfere', 'abandon', 'exclu', 'diplome']).optional(),
});
export type ElevesQuery = z.infer<typeof elevesQuerySchema>;

export const idParamSchema = z.object({
  id: z.string().min(1, 'Identifiant manquant.').max(60),
});

export const sexeSchema = z.enum(['M', 'F']);

export const dateIsoSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ.')
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Date invalide.');

/** Texte facultatif : chaîne vide → null (permet d'effacer une valeur existante). */
const texteFacultatif = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v === '' ? null : v));

const emailFacultatif = z
  .union([emailSchema, z.literal(''), z.null()])
  .optional()
  .transform((v) => (v === '' || v === undefined ? null : v));

/** Élève + tuteur + inscription : utilisé par la création d'élève (phase 2). */
export const creerEleveSchema = z.object({
  nom: z.string().trim().min(2, 'Le nom est requis.').max(80),
  prenom: z.string().trim().min(2, 'Le prénom est requis.').max(80),
  sexe: sexeSchema,
  dateNaissance: dateIsoSchema,
  lieuNaissance: z.string().trim().max(80).optional(),
  telephone: z.string().trim().max(30).optional(),
  adresse: z.string().trim().max(200).optional(),
  tuteur: z
    .object({
      nom: z.string().trim().min(2).max(80),
      prenom: z.string().trim().min(2).max(80),
      lien: z.string().trim().min(2).max(40),
      telephone: z.string().trim().max(30).optional(),
      email: emailSchema.optional(),
    })
    .optional(),
  inscription: z.object({
    classeId: z.string().min(1),
    anneeScolaireId: z.string().min(1),
  }),
});
export type CreerEleveInput = z.infer<typeof creerEleveSchema>;

export const matiereClasseSchema = z.object({
  matiereId: z.string().min(1, 'Matière manquante.'),
  coefficient: z.coerce
    .number()
    .min(0.5, 'Coefficient minimal : 0,5.')
    .max(20, 'Coefficient maximal : 20.'),
  enseignantId: z.string().min(1).optional(),
});

export const fraisClasseSchema = z.object({
  montantInscription: z.coerce.number().min(0, 'Montant négatif interdit.').max(1_000_000_000),
  montantScolarite: z.coerce.number().min(0, 'Montant négatif interdit.').max(1_000_000_000),
});

export const creerClasseSchema = z.object({
  nom: z.string().trim().min(1, 'Le nom est requis.').max(60),
  anneeScolaireId: z.string().min(1, 'Année scolaire manquante.'),
  niveauId: z.string().min(1, 'Niveau manquant.'),
  serieId: z.string().min(1).optional(),
  capacite: z.coerce.number().int().min(1).max(200).optional(),
  profPrincipalId: z.string().min(1).optional(),
  matieres: z
    .array(matiereClasseSchema)
    .min(1, 'Choisissez au moins une matière.')
    .max(30, 'Trop de matières pour une classe.')
    .refine(
      (liste) => new Set(liste.map((m) => m.matiereId)).size === liste.length,
      'Une même matière ne peut être choisie qu’une fois.',
    ),
  frais: fraisClasseSchema.optional(),
});
export type CreerClasseInput = z.infer<typeof creerClasseSchema>;

/** Modification d'une classe : l'année scolaire reste celle de la création. */
export const modifierClasseSchema = creerClasseSchema.omit({ anneeScolaireId: true }).extend({
  serieId: z.string().min(1).nullable().optional(),
  capacite: z.coerce.number().int().min(1).max(200).nullable().optional(),
  profPrincipalId: z.string().min(1).nullable().optional(),
  frais: fraisClasseSchema.nullable().optional(),
});
export type ModifierClasseInput = z.infer<typeof modifierClasseSchema>;

// ─── Modification d'un élève, statut d'inscription ──────────────────────────

export const modifierEleveSchema = z.object({
  nom: z.string().trim().min(2, 'Le nom est requis.').max(80),
  prenom: z.string().trim().min(2, 'Le prénom est requis.').max(80),
  sexe: sexeSchema,
  dateNaissance: dateIsoSchema,
  lieuNaissance: texteFacultatif(80),
  telephone: texteFacultatif(30),
  adresse: texteFacultatif(200),
  tuteur: z
    .object({
      id: z.string().min(1).optional(),
      nom: z.string().trim().min(2, 'Le nom du tuteur est requis.').max(80),
      prenom: z.string().trim().min(2, 'Le prénom du tuteur est requis.').max(80),
      lien: z.string().trim().min(2).max(40),
      telephone: texteFacultatif(30),
      email: emailFacultatif,
    })
    .optional(),
});
export type ModifierEleveInput = z.infer<typeof modifierEleveSchema>;

export const STATUTS_INSCRIPTION = ['actif', 'transfere', 'abandon', 'exclu', 'diplome'] as const;
export const statutInscriptionSchema = z.enum(STATUTS_INSCRIPTION);

export const changerStatutInscriptionSchema = z.object({
  inscriptionId: z.string().min(1).optional(),
  statut: statutInscriptionSchema,
  motif: z.string().trim().max(200).optional(),
  dateSortie: dateIsoSchema.optional(),
});
export type ChangerStatutInscriptionInput = z.infer<typeof changerStatutInscriptionSchema>;

// ─── Référentiel : matières ─────────────────────────────────────────────────

export const codeMatiereSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9_-]{1,14}$/, 'Code attendu : 2 à 15 caractères (A-Z, 0-9, - ou _).');

export const creerMatiereSchema = z.object({
  code: codeMatiereSchema,
  nom: z.string().trim().min(2, 'Le nom est requis.').max(80),
  groupe: texteFacultatif(40),
});
export type CreerMatiereInput = z.infer<typeof creerMatiereSchema>;

export const modifierMatiereSchema = z.object({
  code: codeMatiereSchema.optional(),
  nom: z.string().trim().min(2, 'Le nom est requis.').max(80).optional(),
  groupe: texteFacultatif(40),
});
export type ModifierMatiereInput = z.infer<typeof modifierMatiereSchema>;

// ─── Comptes utilisateurs ───────────────────────────────────────────────────

export const roleAttribuableSchema = z
  .enum(ROLES)
  .refine((r) => r !== 'superadmin', 'Le rôle super administrateur ne peut pas être attribué.');

export const motDePasseSchema = z
  .string()
  .min(8, 'Mot de passe : 8 caractères minimum.')
  .max(200, 'Mot de passe trop long.');

export const creerUtilisateurSchema = z.object({
  email: emailSchema,
  nom: z.string().trim().min(2, 'Le nom est requis.').max(80),
  prenom: z.string().trim().min(2, 'Le prénom est requis.').max(80),
  role: roleAttribuableSchema,
  telephone: texteFacultatif(30),
  specialite: texteFacultatif(80),
  motDePasse: motDePasseSchema.optional(),
});
export type CreerUtilisateurInput = z.infer<typeof creerUtilisateurSchema>;

export const modifierUtilisateurSchema = z.object({
  email: emailSchema.optional(),
  nom: z.string().trim().min(2, 'Le nom est requis.').max(80).optional(),
  prenom: z.string().trim().min(2, 'Le prénom est requis.').max(80).optional(),
  role: roleAttribuableSchema.optional(),
  telephone: texteFacultatif(30),
  specialite: texteFacultatif(80),
  actif: z.boolean().optional(),
});
export type ModifierUtilisateurInput = z.infer<typeof modifierUtilisateurSchema>;

export const reinitialiserMotDePasseSchema = z.object({
  motDePasse: motDePasseSchema.optional(),
});

// ─── Import d'élèves (CSV) ──────────────────────────────────────────────────

export const importElevesSchema = z.object({
  csv: z
    .string()
    .min(1, 'Le fichier est vide.')
    .max(500_000, 'Fichier trop volumineux (500 000 caractères maximum).'),
  anneeScolaireId: z.string().min(1, 'Année scolaire manquante.'),
  classeId: z.string().min(1).optional(),
  dryRun: z.boolean().optional(),
});
export type ImportElevesInput = z.infer<typeof importElevesSchema>;

// ─── Évaluation : périodes, notes, appréciations ────────────────────────────

export const TYPES_PERIODE = ['trimestre', 'semestre', 'examen'] as const;
export const typePeriodeSchema = z.enum(TYPES_PERIODE);
export const typeNoteSchema = z.enum(NOTE_TYPES);

export const valeurNoteSchema = z.union([
  z.null(),
  z
    .number({ error: 'Note numérique attendue.' })
    .min(NOTE_MIN, 'Note entre 0 et 20.')
    .max(NOTE_MAX, 'Note entre 0 et 20.'),
]);

export const creerPeriodeSchema = z.object({
  nom: z.string().trim().min(2, 'Le nom est requis.').max(60),
  type: typePeriodeSchema,
  ordre: z.coerce.number().int().min(1).max(20).optional(),
  dateDebut: dateIsoSchema.nullable().optional(),
  dateFin: dateIsoSchema.nullable().optional(),
  dateLimiteSaisie: dateIsoSchema.nullable().optional(),
  dateConseil: dateIsoSchema.nullable().optional(),
  coefficient: z.coerce.number().min(0.1).max(10).optional(),
});
export type CreerPeriodeInput = z.infer<typeof creerPeriodeSchema>;

export const modifierPeriodeSchema = creerPeriodeSchema.partial();
export type ModifierPeriodeInput = z.infer<typeof modifierPeriodeSchema>;

export const verrouillerPeriodeSchema = z.object({ verrouillee: z.boolean() });

export const saisirNotesSchema = z.object({
  classeMatiereId: z.string().min(1, 'Matière de classe manquante.'),
  periodeId: z.string().min(1, 'Période manquante.'),
  type: typeNoteSchema,
  notes: z
    .array(z.object({ eleveId: z.string().min(1), valeur: valeurNoteSchema }))
    .min(1, 'Aucune note à enregistrer.')
    .max(200),
});
export type SaisirNotesInput = z.infer<typeof saisirNotesSchema>;

export const grilleNotesQuerySchema = z.object({
  classeMatiereId: z.string().min(1),
  periodeId: z.string().min(1),
  type: typeNoteSchema.default('devoir'),
});

export const importNotesSchema = z.object({
  classeMatiereId: z.string().min(1),
  periodeId: z.string().min(1),
  type: typeNoteSchema,
  csv: z.string().min(1, 'Le fichier est vide.').max(200_000, 'Fichier trop volumineux.'),
});
export type ImportNotesInput = z.infer<typeof importNotesSchema>;

export const enregistrerAppreciationSchema = z.object({
  periodeId: z.string().min(1),
  classeMatiereId: z.string().min(1).nullable().optional(),
  texte: z.string().trim().max(600, '600 caractères maximum.'),
});
export type EnregistrerAppreciationInput = z.infer<typeof enregistrerAppreciationSchema>;

// ─── Vie scolaire (P4) : présences, discipline, emploi du temps ────────────

export const statutPresenceSchema = z.enum(STATUTS_PRESENCE);
export const typeEvenementDisciplineSchema = z.enum(TYPES_EVENEMENT_DISCIPLINE);

const heureSchema = z.string().regex(HEURE_REGEX, 'Heure attendue au format HH:MM.');

export const appelQuerySchema = z.object({
  classeId: z.string().min(1, 'Classe manquante.'),
  date: dateIsoSchema.optional(),
  creneauId: z.string().min(1).max(60).optional(),
});
export type AppelQuery = z.infer<typeof appelQuerySchema>;

export const ligneAppelSchema = z.object({
  eleveId: z.string().min(1),
  statut: statutPresenceSchema,
  motif: z.string().trim().max(120, 'Motif trop long (120 caractères maximum).').nullable().optional(),
  justifie: z.boolean().optional(),
});

export const enregistrerAppelSchema = z.object({
  classeId: z.string().min(1, 'Classe manquante.'),
  date: dateIsoSchema,
  creneauId: z.string().min(1).nullable().optional(),
  lignes: z
    .array(ligneAppelSchema)
    .min(1, 'Aucun élève à enregistrer.')
    .max(300, 'Trop d’élèves pour un seul appel.'),
});
export type EnregistrerAppelInput = z.infer<typeof enregistrerAppelSchema>;

export const justifierPresenceSchema = z.object({
  justifie: z.boolean(),
  motif: z.string().trim().max(120).nullable().optional(),
});

export const suiviPresencesQuerySchema = z.object({
  classeId: z.string().min(1, 'Classe manquante.'),
  periodeId: z.string().min(1).max(60).optional(),
});

export const presenceEleveQuerySchema = z.object({
  periodeId: z.string().min(1).max(60).optional(),
});

export const creerEvenementDisciplineSchema = z.object({
  eleveId: z.string().min(1, 'Élève manquant.'),
  date: dateIsoSchema,
  type: typeEvenementDisciplineSchema,
  motif: z.string().trim().min(3, 'Le motif est requis (3 caractères minimum).').max(500),
  sanction: z.string().trim().max(200).nullable().optional(),
  dureeJours: z.coerce.number().int().min(0).max(60).nullable().optional(),
});
export type CreerEvenementDisciplineInput = z.infer<typeof creerEvenementDisciplineSchema>;

export const modifierEvenementDisciplineSchema = z.object({
  date: dateIsoSchema.optional(),
  type: typeEvenementDisciplineSchema.optional(),
  motif: z.string().trim().min(3, 'Le motif est requis (3 caractères minimum).').max(500).optional(),
  sanction: z.string().trim().max(200).nullable().optional(),
  dureeJours: z.coerce.number().int().min(0).max(60).nullable().optional(),
});

export const disciplineQuerySchema = paginationSchema.extend({
  classeId: z.string().min(1).max(60).optional(),
  eleveId: z.string().min(1).max(60).optional(),
  type: typeEvenementDisciplineSchema.optional(),
});

export const creneauSchema = z
  .object({
    classeId: z.string().min(1, 'Classe manquante.'),
    matiereId: z.string().min(1, 'Matière manquante.'),
    enseignantId: z.string().min(1).nullable().optional(),
    jour: z.coerce
      .number()
      .int()
      .refine((v) => (JOURS_SEMAINE as readonly number[]).includes(v), 'Jour entre 1 (lundi) et 6 (samedi).'),
    heureDebut: heureSchema,
    heureFin: heureSchema,
    salle: z.string().trim().max(40).nullable().optional(),
  })
  .refine((v) => v.heureDebut < v.heureFin, {
    message: 'L’heure de fin doit suivre l’heure de début.',
    path: ['heureFin'],
  });
export type CreneauInput = z.infer<typeof creneauSchema>;

export const emploiDuTempsQuerySchema = z.object({
  classeId: z.string().min(1).max(60).optional(),
  enseignantId: z.string().min(1).max(60).optional(),
});

// ─── Finance : situation, encaissements, remises, frais ─────────────────────

export const modePaiementSchema = z.enum(['Wave', 'OrangeMoney', 'MTN', 'Especes', 'Cheque', 'Virement']);
export const typePaiementSchema = z.enum(['inscription', 'scolarite', 'autre']);
export const statutSoldeSchema = z.enum(['solde', 'partiel', 'impaye', 'trop_percu']);

export const situationQuerySchema = paginationSchema.extend({
  classeId: z.string().min(1).max(60).optional(),
  statut: statutSoldeSchema.optional(),
  recherche: z.string().trim().max(80).optional(),
});
export type SituationQuery = z.infer<typeof situationQuerySchema>;

export const paiementsQuerySchema = paginationSchema.extend({
  classeId: z.string().min(1).max(60).optional(),
  mode: modePaiementSchema.optional(),
  statut: z.enum(['valide', 'annule']).optional(),
  dateDu: dateIsoSchema.optional(),
  dateAu: dateIsoSchema.optional(),
  recherche: z.string().trim().max(80).optional(),
});
export type PaiementsQuery = z.infer<typeof paiementsQuerySchema>;

export const creerPaiementSchema = z.object({
  eleveId: z.string().min(1, 'Élève manquant.'),
  montant: z.coerce.number().positive('Le montant doit être supérieur à zéro.').max(1_000_000_000),
  type: typePaiementSchema,
  datePaiement: dateIsoSchema,
  mode: modePaiementSchema,
  reference: z.string().trim().max(80).nullable().optional(),
  echeanceId: z.string().min(1).max(60).nullable().optional(),
  cleIdempotence: z.string().trim().min(8, 'Clé d’idempotence trop courte.').max(80).optional(),
});
export type CreerPaiementInput = z.infer<typeof creerPaiementSchema>;

export const annulerPaiementSchema = z.object({
  motif: z.string().trim().min(3, 'Le motif est requis (3 caractères minimum).').max(300),
});

export const remisesQuerySchema = z.object({
  classeId: z.string().min(1).max(60).optional(),
  eleveId: z.string().min(1).max(60).optional(),
  actif: z.enum(['true', 'false']).optional(),
});

export const creerRemiseSchema = z
  .object({
    eleveId: z.string().min(1, 'Élève manquant.'),
    type: z.enum(['montant', 'pourcentage']),
    valeur: z.coerce.number().positive('La valeur de la remise doit être positive.').max(100_000_000),
    motif: z.string().trim().min(3, 'Le motif est requis (3 caractères minimum).').max(200),
  })
  .superRefine((remise, ctx) => {
    if (remise.type === 'pourcentage' && remise.valeur > 100) {
      ctx.addIssue({
        code: 'custom',
        path: ['valeur'],
        message: 'Un pourcentage ne peut pas dépasser 100.',
      });
    }
  });
export type CreerRemiseInput = z.infer<typeof creerRemiseSchema>;

export const modifierRemiseSchema = z
  .object({
    actif: z.boolean().optional(),
    valeur: z.coerce.number().positive('La valeur de la remise doit être positive.').max(100_000_000).optional(),
    motif: z.string().trim().min(3, 'Le motif est requis (3 caractères minimum).').max(200).optional(),
  })
  .refine((remise) => remise.actif !== undefined || remise.valeur !== undefined || remise.motif !== undefined, {
    message: 'Aucune modification à enregistrer.',
  });
export type ModifierRemiseInput = z.infer<typeof modifierRemiseSchema>;

export const echeanceInputSchema = z.object({
  libelle: z.string().trim().min(1, 'Le libellé est requis.').max(60),
  montant: z.coerce.number().min(0, 'Montant négatif interdit.').max(1_000_000_000),
  dateLimite: dateIsoSchema,
});

export const modifierFraisSchema = z
  .object({
    montantInscription: z.coerce.number().min(0, 'Montant négatif interdit.').max(1_000_000_000),
    montantScolarite: z.coerce.number().min(0, 'Montant négatif interdit.').max(1_000_000_000),
    echeances: z.array(echeanceInputSchema).max(12, '12 échéances au maximum.').optional(),
  })
  .superRefine((frais, ctx) => {
    if (!frais.echeances) return;
    const total = frais.echeances.reduce((somme, echeance) => somme + echeance.montant, 0);
    if (Math.abs(total - frais.montantScolarite) > 0.005) {
      ctx.addIssue({
        code: 'custom',
        path: ['echeances'],
        message: 'La somme des échéances doit être égale au montant de la scolarité.',
      });
    }
  });
export type ModifierFraisInput = z.infer<typeof modifierFraisSchema>;

// ─── Pilotage & clôture (P6) ───────────────────────────────────────────────

export const decisionSchema = z.enum(['admis', 'passage_conditionnel', 'redouble', 'exclusion']);

export const statistiquesQuerySchema = z.object({
  anneeId: z.string().min(1).max(60).optional(),
});
export type StatistiquesQuery = z.infer<typeof statistiquesQuerySchema>;

export const archivesQuerySchema = z.object({
  anneeId: z.string().min(1, 'Année manquante.').max(60),
});
export type ArchivesQuery = z.infer<typeof archivesQuerySchema>;

export const periodeSuivanteSchema = z
  .object({
    nom: z.string().trim().min(2, 'Le nom est requis.').max(60),
    type: typePeriodeSchema,
    ordre: z.coerce.number().int().min(1, 'Ordre invalide.').max(12, '12 périodes au maximum.'),
    dateDebut: dateIsoSchema.nullable().optional(),
    dateFin: dateIsoSchema.nullable().optional(),
    dateLimiteSaisie: dateIsoSchema.nullable().optional(),
    dateConseil: dateIsoSchema.nullable().optional(),
    coefficient: z.coerce.number().min(0.1).max(10).optional(),
    verrouillee: z.boolean().optional(),
  })
  .superRefine((periode, ctx) => {
    if (periode.dateDebut && periode.dateFin && periode.dateFin < periode.dateDebut) {
      ctx.addIssue({ code: 'custom', path: ['dateFin'], message: 'La date de fin doit suivre la date de début.' });
    }
  });
export type PeriodeSuivanteInput = z.infer<typeof periodeSuivanteSchema>;

export const decisionClotureSchema = z.object({
  inscriptionId: z.string().min(1, 'Inscription manquante.'),
  decision: decisionSchema.nullable().optional(),
  reinscrire: z.boolean(),
  classeCibleId: z.string().min(1).nullable().optional(),
});

export const clotureSchema = z
  .object({
    anneeSuivante: z.object({
      libelle: z.string().trim().min(4, 'Le libellé est requis.').max(20, '20 caractères au maximum.'),
      dateDebut: dateIsoSchema,
      dateFin: dateIsoSchema,
    }),
    periodes: z.array(periodeSuivanteSchema).max(12, '12 périodes au maximum.').optional(),
    eleves: z.array(decisionClotureSchema).max(2000, '2000 élèves au maximum.'),
  })
  .superRefine((cloture, ctx) => {
    const { dateDebut, dateFin } = cloture.anneeSuivante;
    if (dateFin <= dateDebut) {
      ctx.addIssue({
        code: 'custom',
        path: ['anneeSuivante', 'dateFin'],
        message: 'La date de fin doit suivre la date de début.',
      });
    }
    if (cloture.periodes) {
      const ordres = new Set<number>();
      cloture.periodes.forEach((periode, index) => {
        if (ordres.has(periode.ordre)) {
          ctx.addIssue({
            code: 'custom',
            path: ['periodes', index, 'ordre'],
            message: 'Deux périodes ne peuvent pas avoir le même ordre.',
          });
        }
        ordres.add(periode.ordre);
      });
    }
    const vus = new Set<string>();
    cloture.eleves.forEach((eleve, index) => {
      if (vus.has(eleve.inscriptionId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['eleves', index, 'inscriptionId'],
          message: 'Un élève apparaît plusieurs fois dans la clôture.',
        });
      }
      vus.add(eleve.inscriptionId);
      if (eleve.reinscrire && !eleve.classeCibleId) {
        ctx.addIssue({
          code: 'custom',
          path: ['eleves', index, 'classeCibleId'],
          message: 'Choisissez une classe de réinscription.',
        });
      }
      if (!eleve.reinscrire && eleve.classeCibleId) {
        ctx.addIssue({
          code: 'custom',
          path: ['eleves', index, 'classeCibleId'],
          message: 'Une classe cible ne peut pas être fournie sans réinscription.',
        });
      }
    });
  });
export type ClotureInput = z.infer<typeof clotureSchema>;

export const creerInscriptionSchema = z.object({
  anneeScolaireId: z.string().min(1, 'Année manquante.'),
  classeId: z.string().min(1, 'Classe manquante.'),
  dateEntree: dateIsoSchema.optional(),
});
export type CreerInscriptionInput = z.infer<typeof creerInscriptionSchema>;

export const changerClasseSchema = z.object({
  classeId: z.string().min(1, 'Classe manquante.'),
});
export type ChangerClasseInput = z.infer<typeof changerClasseSchema>;

export const inscriptionParamsSchema = z.object({
  id: z.string().min(1, 'Identifiant élève manquant.').max(60),
  inscriptionId: z.string().min(1, 'Inscription manquante.').max(60),
});
export type InscriptionParams = z.infer<typeof inscriptionParamsSchema>;

// ─── Paramétrage de l'établissement (P6.5 — lot 6) ──────────────────────────

export const modifierEcoleSchema = z.object({
  nom: z.string().trim().min(2, "Le nom de l'établissement est requis.").max(120).optional(),
  adresse: texteFacultatif(200),
  ville: texteFacultatif(80),
  pays: z.string().trim().min(2, 'Le pays est requis.').max(80).optional(),
  devise: z
    .string()
    .trim()
    .min(2, 'La devise est requise.')
    .max(8)
    .transform((v) => v.toUpperCase())
    .optional(),
  telephone: texteFacultatif(40),
  email: emailFacultatif,
  dateCartes: dateIsoSchema.nullable().optional(),
});
export type ModifierEcoleInput = z.infer<typeof modifierEcoleSchema>;

/** Création d'un établissement par le super administrateur (multi-écoles, L6.8). */
export const creerEcoleSchema = z
  .object({
    nom: z.string().trim().min(2, 'Le nom de l’établissement est requis.').max(120),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]{2,60}$/, 'Code établissement : 2 à 60 caractères (minuscules, chiffres, tirets).'),
    adresse: texteFacultatif(200),
    ville: texteFacultatif(80),
    pays: z.string().trim().min(2, 'Le pays est requis.').max(80).default("Côte d'Ivoire"),
    devise: z
      .string()
      .trim()
      .min(2, 'La devise est requise.')
      .max(8)
      .transform((v) => v.toUpperCase())
      .default('XOF'),
    telephone: texteFacultatif(40),
    email: emailFacultatif,
    annee: z.object({
      libelle: z.string().trim().min(4, 'Libellé d’année requis (ex. 2026-2027).').max(20),
      dateDebut: dateIsoSchema,
      dateFin: dateIsoSchema,
    }),
    admin: z.object({
      nom: z.string().trim().min(2, 'Le nom est requis.').max(80),
      prenom: z.string().trim().min(2, 'Le prénom est requis.').max(80),
      email: emailSchema,
    }),
  })
  .superRefine((valeur, ctx) => {
    if (valeur.annee.dateFin <= valeur.annee.dateDebut) {
      ctx.addIssue({
        code: 'custom',
        path: ['annee', 'dateFin'],
        message: 'La date de fin doit suivre la date de début.',
      });
    }
  });
export type CreerEcoleInput = z.infer<typeof creerEcoleSchema>;

const codeReferentielSchema = z
  .string()
  .trim()
  .min(1, 'Le code est requis.')
  .max(20, '20 caractères au maximum.')
  .transform((v) => v.toUpperCase());

export const creerCycleSchema = z.object({
  code: codeReferentielSchema,
  libelle: z.string().trim().min(2, 'Le libellé est requis.').max(80),
  ministere: texteFacultatif(120),
  dren: texteFacultatif(120),
  iep: texteFacultatif(120),
});
export type CreerCycleInput = z.infer<typeof creerCycleSchema>;
export const modifierCycleSchema = creerCycleSchema.partial();
export type ModifierCycleInput = z.infer<typeof modifierCycleSchema>;

export const creerNiveauSchema = z.object({
  libelle: z.string().trim().min(1, 'Le libellé est requis.').max(60),
  ordre: z.coerce.number().int().min(0).max(99).optional(),
  cycleId: z.string().min(1, 'Le cycle est requis.').max(60),
});
export type CreerNiveauInput = z.infer<typeof creerNiveauSchema>;
export const modifierNiveauSchema = creerNiveauSchema.partial();
export type ModifierNiveauInput = z.infer<typeof modifierNiveauSchema>;

export const creerSerieSchema = z.object({
  code: codeReferentielSchema,
  libelle: texteFacultatif(80),
  niveauId: z.string().min(1, 'Le niveau est requis.').max(60),
});
export type CreerSerieInput = z.infer<typeof creerSerieSchema>;
export const modifierSerieSchema = creerSerieSchema.partial();
export type ModifierSerieInput = z.infer<typeof modifierSerieSchema>;

export const assetEcoleSchema = z.object({
  type: z.enum(['logo', 'signature', 'cachet']),
  dataUrl: z
    .string()
    .max(900_000, 'Image trop volumineuse (500 Ko maximum).')
    .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/, 'Image PNG ou JPEG attendue.')
    .nullable(),
});
export type AssetEcoleInput = z.infer<typeof assetEcoleSchema>;

// ─── États financiers (P6.5) ────────────────────────────────────────────────

export const etatsSousSeuilQuerySchema = z.object({
  classeId: z.string().min(1).max(60).optional(),
  cycleId: z.string().min(1).max(60).optional(),
  mode: z.enum(['montant', 'pourcentage']).optional(),
  seuil: z.coerce.number().min(0, 'Seuil négatif interdit.').max(1_000_000_000).optional(),
});
export type EtatsSousSeuilQuery = z.infer<typeof etatsSousSeuilQuerySchema>;

export const etatsFinanceQuerySchema = z.object({
  classeId: z.string().min(1).max(60).optional(),
  cycleId: z.string().min(1).max(60).optional(),
});
export type EtatsFinanceQuery = z.infer<typeof etatsFinanceQuerySchema>;

export const caisseQuerySchema = z.object({
  date: dateIsoSchema.optional(),
});
export type CaisseQuery = z.infer<typeof caisseQuerySchema>;
