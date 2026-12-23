/**
 * Schémas Zod partagés entre l'API et le front.
 * Toute entrée externe (corps, paramètres de requête) passe par l'un d'eux.
 */
import { z } from 'zod';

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

/** Élève + tuteur + inscription : utilisé par la création d'élève (phase 2). */
export const creerEleveSchema = z.object({
  nom: z.string().trim().min(2, 'Le nom est requis.').max(80),
  prenom: z.string().trim().min(2, 'Le prénom est requis.').max(80),
  sexe: sexeSchema,
  dateNaissance: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ.')
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Date de naissance invalide.'),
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
