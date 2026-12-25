/**
 * Moteur de calcul des notes et moyennes.
 *
 * Toutes les fonctions sont pures : elles ne lisent ni la base, ni l'heure,
 * ni l'environnement. Elles sont partagées par l'API (bulletins, statistiques)
 * et par le front (aperçus), et couvertes par des tests unitaires.
 */

export const NOTE_TYPES = ['interro1', 'interro2', 'devoir', 'composition', 'examen'] as const;
export type TypeNote = (typeof NOTE_TYPES)[number];

const TYPES_DEVOIR: readonly TypeNote[] = ['interro1', 'interro2', 'devoir'];
const TYPES_COMPOSITION: readonly TypeNote[] = ['composition', 'examen'];

export const NOTE_MIN = 0;
export const NOTE_MAX = 20;

export interface NoteBrute {
  type: TypeNote;
  valeur: number;
}

export interface MoyenneMatiereResultat {
  /** Moyenne de la matière sur 20, arrondie à 2 décimales. */
  moyenne: number;
  moyenneDevoirs: number | null;
  moyenneCompositions: number | null;
  nombreNotes: number;
}

export interface MatiereNotes {
  matiereId: string;
  nom?: string;
  coefficient: number;
  notes: readonly NoteBrute[];
}

export interface DetailMatiere {
  matiereId: string;
  nom?: string;
  coefficient: number;
  moyenne: number;
  nombreNotes: number;
  /** moyenne × coefficient */
  points: number;
  rang?: number;
}

export interface MoyenneGeneraleResultat {
  /** `null` lorsque aucune matière n'a de note. */
  moyenne: number | null;
  totalCoefficients: number;
  totalPoints: number;
  matieres: DetailMatiere[];
}

export interface MoyenneEleve {
  eleveId: string;
  moyenne: number | null;
}

export interface RangEleve {
  eleveId: string;
  moyenne: number | null;
  /** 1 + nombre de moyennes strictement supérieures ; `null` sans moyenne. */
  rang: number | null;
}

export interface SeuilMention {
  min: number;
  label: string;
}

export const MENTIONS_PAR_DEFAUT: readonly SeuilMention[] = [
  { min: 16, label: 'Très Bien' },
  { min: 14, label: 'Bien' },
  { min: 12, label: 'Assez Bien' },
  { min: 10, label: 'Passable' },
  { min: 0, label: 'Insuffisant' },
];

export interface SeuilsDecision {
  /** Seuil d'admission (défaut 10). */
  admis: number;
  /** Seuil de passage conditionnel (défaut 8). */
  passageConditionnel: number;
  /** Seuil de redoublement (défaut 7) ; en dessous : exclusion. */
  redouble: number;
}

export const SEUILS_DECISION_DEFAUT: SeuilsDecision = {
  admis: 10,
  passageConditionnel: 8,
  redouble: 7,
};

export type Decision = 'admis' | 'passage_conditionnel' | 'redouble' | 'exclusion';

export interface PeriodeMoyenne {
  moyenne: number | null;
  coefficient: number;
}

/** Arrondi à 2 décimales, sans dérive binaire (15.005 → 15.01). */
export function arrondi2(valeur: number): number {
  return Math.round((valeur + Number.EPSILON) * 100) / 100;
}

function estNoteValide(valeur: number): boolean {
  return Number.isFinite(valeur) && valeur >= NOTE_MIN && valeur <= NOTE_MAX;
}

function moyenneArithmetique(valeurs: readonly number[]): number {
  let somme = 0;
  for (const v of valeurs) somme += v;
  return somme / valeurs.length;
}

export interface PoidsMoyenne {
  /** Poids de la moyenne des devoirs (défaut 1). */
  poidsDevoirs: number;
  /** Poids de la moyenne des compositions (défaut 2). */
  poidsCompositions: number;
}

export const POIDS_MOYENNE_DEFAUT: PoidsMoyenne = { poidsDevoirs: 1, poidsCompositions: 2 };

/**
 * Moyenne d'une matière.
 *
 * Formule par défaut : (moyenne des devoirs + 2 × moyenne des compositions) / 3,
 * soit la moyenne pondérée des deux blocs (poids par défaut 1 et 2, réglables
 * par établissement via `parametres.notation`).
 * - devoirs : interro1, interro2, devoir
 * - compositions : composition, examen
 * Sans composition, la moyenne des devoirs s'applique.
 * Sans devoir, la moyenne des compositions s'applique.
 * Sans aucune note valide, la fonction renvoie `null` : la matière est alors
 * exclue de la moyenne générale (elle ne compte jamais 0).
 */
export function calculerMoyenneMatiere(
  notes: readonly NoteBrute[],
  poids: PoidsMoyenne = POIDS_MOYENNE_DEFAUT,
): MoyenneMatiereResultat | null {
  const valides = notes.filter((n) => estNoteValide(n.valeur));
  if (valides.length === 0) return null;

  const devoirs: number[] = [];
  const compositions: number[] = [];
  for (const n of valides) {
    if (TYPES_COMPOSITION.includes(n.type)) compositions.push(n.valeur);
    else if (TYPES_DEVOIR.includes(n.type)) devoirs.push(n.valeur);
  }

  const moyenneDevoirs = devoirs.length > 0 ? arrondi2(moyenneArithmetique(devoirs)) : null;
  const moyenneCompositions =
    compositions.length > 0 ? arrondi2(moyenneArithmetique(compositions)) : null;

  let moyenne: number;
  if (moyenneDevoirs !== null && moyenneCompositions !== null) {
    const poidsDevoirs = Number.isFinite(poids.poidsDevoirs) && poids.poidsDevoirs > 0 ? poids.poidsDevoirs : POIDS_MOYENNE_DEFAUT.poidsDevoirs;
    const poidsCompositions =
      Number.isFinite(poids.poidsCompositions) && poids.poidsCompositions > 0
        ? poids.poidsCompositions
        : POIDS_MOYENNE_DEFAUT.poidsCompositions;
    moyenne = arrondi2(
      (poidsDevoirs * moyenneDevoirs + poidsCompositions * moyenneCompositions) / (poidsDevoirs + poidsCompositions),
    );
  } else if (moyenneCompositions !== null) {
    moyenne = moyenneCompositions;
  } else {
    moyenne = moyenneDevoirs ?? 0;
  }

  return {
    moyenne,
    moyenneDevoirs,
    moyenneCompositions,
    nombreNotes: valides.length,
  };
}

/**
 * Moyenne générale pondérée par les coefficients des matières.
 * Les matières sans aucune note sont exclues du calcul.
 * Les matières avec la moyenne la plus faible restent incluses, même à 0.
 */
export function calculerMoyenneGenerale(
  matieres: readonly MatiereNotes[],
  poids: PoidsMoyenne = POIDS_MOYENNE_DEFAUT,
): MoyenneGeneraleResultat {
  const details: DetailMatiere[] = [];
  let totalCoef = 0;
  let totalPoints = 0;

  for (const matiere of matieres) {
    if (!Number.isFinite(matiere.coefficient) || matiere.coefficient <= 0) continue;
    const resultat = calculerMoyenneMatiere(matiere.notes, poids);
    if (resultat === null) continue;

    const points = resultat.moyenne * matiere.coefficient;
    details.push({
      matiereId: matiere.matiereId,
      ...(matiere.nom !== undefined ? { nom: matiere.nom } : {}),
      coefficient: matiere.coefficient,
      moyenne: resultat.moyenne,
      nombreNotes: resultat.nombreNotes,
      points: arrondi2(points),
    });
    totalCoef += matiere.coefficient;
    totalPoints += points;
  }

  const moyenne = totalCoef > 0 ? arrondi2(totalPoints / totalCoef) : null;

  return {
    moyenne,
    totalCoefficients: arrondi2(totalCoef),
    totalPoints: arrondi2(totalPoints),
    matieres: details,
  };
}

/**
 * Rang d'une moyenne parmi un ensemble, avec ex-aequo.
 * Deux élèves à 15.00 sont tous les deux 1ers ; le suivant est 3e.
 */
export function calculerRang(moyenne: number, toutesLesMoyennes: readonly (number | null)[]): number {
  const cible = arrondi2(moyenne);
  let rang = 1;
  for (const m of toutesLesMoyennes) {
    if (m === null) continue;
    if (arrondi2(m) > cible) rang += 1;
  }
  return rang;
}

/**
 * Classement complet d'une classe, avec ex-aequo, trié par moyenne décroissante.
 * Les élèves sans moyenne sont placés en fin de classement, rang `null`.
 */
export function calculerClassement(eleves: readonly MoyenneEleve[]): RangEleve[] {
  const avecMoyenne = eleves.filter((e) => e.moyenne !== null);
  const sansMoyenne = eleves.filter((e) => e.moyenne === null);
  const moyennes = avecMoyenne.map((e) => e.moyenne as number);

  const classes = avecMoyenne
    .map((e) => ({
      eleveId: e.eleveId,
      moyenne: arrondi2(e.moyenne as number),
      rang: calculerRang(e.moyenne as number, moyennes),
    }))
    .sort((a, b) => b.moyenne - a.moyenne);

  return [
    ...classes,
    ...sansMoyenne.map((e) => ({ eleveId: e.eleveId, moyenne: null, rang: null })),
  ];
}

/** Mention correspondant à une moyenne, selon des seuils décroissants. */
export function mention(
  moyenne: number,
  seuils: readonly SeuilMention[] = MENTIONS_PAR_DEFAUT,
): string {
  const ordonnes = [...seuils].sort((a, b) => b.min - a.min);
  for (const seuil of ordonnes) {
    if (moyenne >= seuil.min) return seuil.label;
  }
  return ordonnes[ordonnes.length - 1]?.label ?? 'Insuffisant';
}

/**
 * Moyenne annuelle : moyenne pondérée des périodes renseignées.
 * Les périodes sans moyenne (élève non évalué) sont ignorées.
 */
export function calculerMoyenneAnnuelle(periodes: readonly PeriodeMoyenne[]): number | null {
  let points = 0;
  let coef = 0;
  for (const p of periodes) {
    if (p.moyenne === null) continue;
    if (!Number.isFinite(p.coefficient) || p.coefficient <= 0) continue;
    points += p.moyenne * p.coefficient;
    coef += p.coefficient;
  }
  return coef > 0 ? arrondi2(points / coef) : null;
}

/**
 * Décision de fin d'année à partir de la moyenne annuelle.
 * Renvoie `null` si l'élève n'a aucune moyenne (décision manuelle requise).
 */
export function decisionFinAnnee(
  moyenne: number | null,
  seuils: SeuilsDecision = SEUILS_DECISION_DEFAUT,
): Decision | null {
  if (moyenne === null) return null;
  const m = arrondi2(moyenne);
  if (m >= seuils.admis) return 'admis';
  if (m >= seuils.passageConditionnel) return 'passage_conditionnel';
  if (m >= seuils.redouble) return 'redouble';
  return 'exclusion';
}
