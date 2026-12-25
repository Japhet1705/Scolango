/**
 * Paramètres par établissement (P6.5 — lot 6) : barèmes de mentions et de
 * décisions de fin d'année, jours de classe et jours fériés, préfixes de
 * numérotation (matricule, reçu) et pondération de la formule de moyenne.
 * Stockés dans `Ecole.parametres` (JSON) ; toute valeur absente reprend le défaut.
 */
import { z } from 'zod';
import { SEUILS_DECISION_DEFAUT, type SeuilMention } from './notes.js';
import { dateIsoSchema } from './schemas.js';

const seuilsMentionsSchema = z
  .object({
    tb: z.coerce.number().min(0, 'Seuil négatif interdit.').max(20, 'Seuil au plus 20.'),
    b: z.coerce.number().min(0, 'Seuil négatif interdit.').max(20, 'Seuil au plus 20.'),
    ab: z.coerce.number().min(0, 'Seuil négatif interdit.').max(20, 'Seuil au plus 20.'),
    passable: z.coerce.number().min(0, 'Seuil négatif interdit.').max(20, 'Seuil au plus 20.'),
  })
  .superRefine((seuils, ctx) => {
    if (!(seuils.tb > seuils.b && seuils.b > seuils.ab && seuils.ab > seuils.passable)) {
      ctx.addIssue({
        code: 'custom',
        path: ['tb'],
        message: 'Seuils strictement décroissants attendus : Très Bien > Bien > Assez Bien > Passable.',
      });
    }
  });

const seuilsDecisionsSchema = z
  .object({
    admis: z.coerce.number().min(0, 'Seuil négatif interdit.').max(20, 'Seuil au plus 20.'),
    passageConditionnel: z.coerce.number().min(0, 'Seuil négatif interdit.').max(20, 'Seuil au plus 20.'),
    redouble: z.coerce.number().min(0, 'Seuil négatif interdit.').max(20, 'Seuil au plus 20.'),
  })
  .superRefine((seuils, ctx) => {
    if (!(seuils.admis > seuils.passageConditionnel && seuils.passageConditionnel > seuils.redouble)) {
      ctx.addIssue({
        code: 'custom',
        path: ['admis'],
        message: 'Seuils strictement décroissants attendus : Admis > Passage conditionnel > Redoublement.',
      });
    }
  });

const prefixeSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{1,8}$/, 'Préfixe de 1 à 8 lettres ou chiffres.')
  .transform((valeur) => valeur.toUpperCase());

const joursClasseSchema = z
  .array(z.coerce.number().int().min(1, 'Jour entre 1 (lundi) et 6 (samedi).').max(6, 'Jour entre 1 (lundi) et 6 (samedi).'))
  .min(1, 'Au moins un jour de classe.')
  .max(6, 'Six jours de classe au maximum.')
  .refine((jours) => new Set(jours).size === jours.length, 'Jour de classe en double.')
  .transform((jours) => [...jours].sort((a, b) => a - b));

const feriesSchema = z
  .array(dateIsoSchema)
  .max(366, '366 jours fériés au maximum.')
  .refine((jours) => new Set(jours).size === jours.length, 'Jour férié en double.')
  .transform((jours) => [...jours].sort());

const affectationSchema = z.object({
  niveauId: z.string().min(1, 'Niveau manquant.').max(60),
  matiereId: z.string().min(1, 'Matière manquante.').max(60),
  enseignantId: z.string().min(1, 'Enseignant manquant.').max(60),
});

const affectationsSchema = z
  .array(affectationSchema)
  .max(500, '500 affectations au maximum.')
  .refine(
    (liste) => new Set(liste.map((a) => `${a.niveauId}:${a.matiereId}`)).size === liste.length,
    'Une seule affectation par couple niveau × matière.',
  );

export const parametresEcoleSchema = z.object({
  mentions: seuilsMentionsSchema,
  decisions: seuilsDecisionsSchema,
  joursClasse: joursClasseSchema,
  feries: feriesSchema,
  prefixes: z.object({ matricule: prefixeSchema, recu: prefixeSchema }),
  notation: z.object({
    poidsDevoirs: z.coerce.number().min(0.1, 'Poids entre 0,1 et 10.').max(10, 'Poids entre 0,1 et 10.'),
    poidsCompositions: z.coerce.number().min(0.1, 'Poids entre 0,1 et 10.').max(10, 'Poids entre 0,1 et 10.'),
  }),
  /** Enseignant par défaut d'une matière pour un niveau (pré-remplissage des classes). */
  affectations: affectationsSchema.default([]),
});
export type ParametresEcole = z.infer<typeof parametresEcoleSchema>;

export const PARAMETRES_DEFAUT: ParametresEcole = {
  mentions: { tb: 16, b: 14, ab: 12, passable: 10 },
  decisions: { ...SEUILS_DECISION_DEFAUT },
  joursClasse: [1, 2, 3, 4, 5, 6],
  feries: [],
  prefixes: { matricule: 'MAT', recu: 'REC' },
  notation: { poidsDevoirs: 1, poidsCompositions: 2 },
  affectations: [],
};

function enObjet(valeur: unknown): Record<string, unknown> {
  return valeur !== null && typeof valeur === 'object' && !Array.isArray(valeur)
    ? (valeur as Record<string, unknown>)
    : {};
}

function copieDefaut(): ParametresEcole {
  return {
    mentions: { ...PARAMETRES_DEFAUT.mentions },
    decisions: { ...PARAMETRES_DEFAUT.decisions },
    joursClasse: [...PARAMETRES_DEFAUT.joursClasse],
    feries: [],
    prefixes: { ...PARAMETRES_DEFAUT.prefixes },
    notation: { ...PARAMETRES_DEFAUT.notation },
    affectations: [],
  };
}

/**
 * Lit les paramètres stockés (JSON) en complétant avec les défauts ; toute
 * valeur invalide est ignorée au profit du défaut plutôt que de faire échouer
 * l'affichage (les écritures, elles, sont strictement validées).
 */
export function lireParametres(brut: unknown): ParametresEcole {
  if (brut === null || brut === undefined) return copieDefaut();
  const source = enObjet(brut);
  const candidat = {
    mentions: { ...PARAMETRES_DEFAUT.mentions, ...enObjet(source.mentions) },
    decisions: { ...PARAMETRES_DEFAUT.decisions, ...enObjet(source.decisions) },
    joursClasse: Array.isArray(source.joursClasse) ? source.joursClasse : PARAMETRES_DEFAUT.joursClasse,
    feries: Array.isArray(source.feries) ? source.feries : [],
    prefixes: { ...PARAMETRES_DEFAUT.prefixes, ...enObjet(source.prefixes) },
    notation: { ...PARAMETRES_DEFAUT.notation, ...enObjet(source.notation) },
    affectations: Array.isArray(source.affectations) ? source.affectations : [],
  };
  const resultat = parametresEcoleSchema.safeParse(candidat);
  return resultat.success ? resultat.data : copieDefaut();
}

/** Enseignant par défaut d'une matière dans un niveau, ou `null`. */
export function enseignantParDefaut(
  parametres: ParametresEcole,
  niveauId: string,
  matiereId: string,
): string | null {
  return (
    parametres.affectations.find((a) => a.niveauId === niveauId && a.matiereId === matiereId)?.enseignantId ??
    null
  );
}

/** Barème de mentions (seuils décroissants + « Insuffisant » en plancher). */
export function seuilsMentions(parametres: ParametresEcole): SeuilMention[] {
  return [
    { min: parametres.mentions.tb, label: 'Très Bien' },
    { min: parametres.mentions.b, label: 'Bien' },
    { min: parametres.mentions.ab, label: 'Assez Bien' },
    { min: parametres.mentions.passable, label: 'Passable' },
    { min: 0, label: 'Insuffisant' },
  ];
}
