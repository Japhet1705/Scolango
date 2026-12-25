import { arrondi2, mention, MENTIONS_PAR_DEFAUT, type Decision, type SeuilMention } from './notes.js';

// ─── Pilotage : statistiques ───────────────────────────────────────────────

export interface StatsMoyennes {
  /** Nombre d'élèves pris en compte (moyennes nulles incluses). */
  effectif: number;
  /** Nombre d'élèves ayant au moins une moyenne. */
  evalues: number;
  moyenne: number | null;
  min: number | null;
  max: number | null;
  /** Part des évalués à la moyenne ou plus (%), au centième. */
  tauxReussite: number | null;
  /** Répartition par mention (libellé → nombre d'élèves). */
  mentions: Record<string, number>;
}

/**
 * Statistiques descriptives d'une série de moyennes : les valeurs nulles
 * (élève sans note) sont comptées dans l'effectif mais exclues des calculs.
 */
export function statistiquesMoyennes(
  moyennes: readonly (number | null)[],
  options: { seuil?: number; mentions?: readonly SeuilMention[] } = {},
): StatsMoyennes {
  const seuil = options.seuil ?? 10;
  const seuilsMentions = options.mentions ?? MENTIONS_PAR_DEFAUT;
  const valeurs = moyennes
    .filter((m): m is number => m !== null && Number.isFinite(m))
    .map((m) => arrondi2(m));
  const effectif = moyennes.length;
  const evalues = valeurs.length;
  if (evalues === 0) {
    return { effectif, evalues: 0, moyenne: null, min: null, max: null, tauxReussite: null, mentions: {} };
  }
  let somme = 0;
  let admis = 0;
  let min = valeurs[0]!;
  let max = valeurs[0]!;
  const mentions: Record<string, number> = {};
  for (const valeur of valeurs) {
    somme += valeur;
    if (valeur >= seuil) admis += 1;
    if (valeur < min) min = valeur;
    if (valeur > max) max = valeur;
    const label = mention(valeur, seuilsMentions);
    mentions[label] = (mentions[label] ?? 0) + 1;
  }
  return {
    effectif,
    evalues,
    moyenne: arrondi2(somme / evalues),
    min,
    max,
    tauxReussite: arrondi2((admis / evalues) * 100),
    mentions,
  };
}

// ─── Clôture d'année ───────────────────────────────────────────────────────

export const DECISIONS: readonly Decision[] = ['admis', 'passage_conditionnel', 'redouble', 'exclusion'];

export const LIBELLES_DECISION: Record<Decision, string> = {
  admis: 'Admis',
  passage_conditionnel: 'Passage conditionnel',
  redouble: 'Redouble',
  exclusion: 'Exclusion',
};

/** Décale une date d'un an, en ramenant le 29 février au 28 les années non bissextiles. */
export function decalerDateUnAn(date: Date): Date {
  const annee = date.getUTCFullYear() + 1;
  const mois = date.getUTCMonth();
  const decale = new Date(
    Date.UTC(annee, mois, date.getUTCDate(), date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds(), date.getUTCMilliseconds()),
  );
  if (decale.getUTCMonth() !== mois) decale.setUTCDate(0);
  return decale;
}

/**
 * Libellé de l'année suivante déduit d'un libellé « AAAA-AAAA » (ex. « 2025-2026 »
 * → « 2026-2027 »). Renvoie null si le libellé n'est pas reconnu.
 */
export function anneeSuivanteLibelle(libelle: string): string | null {
  const m = /^(\d{4})\s*-\s*(\d{4})$/.exec(libelle.trim());
  if (!m) return null;
  const debut = Number(m[1]);
  const fin = Number(m[2]);
  if (fin !== debut + 1) return null;
  return `${debut + 1}-${fin + 1}`;
}

export interface AnneeDates {
  libelle: string;
  dateDebut: Date;
  dateFin: Date;
}

/** Proposition d'année suivante : libellé incrémenté, dates décalées d'un an. */
export function proposerAnneeSuivante(annee: AnneeDates): AnneeDates {
  const anneeDebut = annee.dateDebut.getUTCFullYear();
  const libelle = anneeSuivanteLibelle(annee.libelle) ?? `${anneeDebut + 1}-${anneeDebut + 2}`;
  return {
    libelle,
    dateDebut: decalerDateUnAn(annee.dateDebut),
    dateFin: decalerDateUnAn(annee.dateFin),
  };
}

export interface ClasseRef {
  id: string;
  nom: string;
  niveauOrdre: number;
  serieId: string | null;
}

/**
 * Classe de l'année suivante proposée pour un élève : niveau d'ordre + 1,
 * en préférant la même série (ou l'absence de série). Renvoie null s'il
 * n'existe aucune classe du niveau suivant (placement manuel nécessaire).
 */
export function classeSuivanteProposee(classe: ClasseRef, classes: readonly ClasseRef[]): ClasseRef | null {
  const cibles = classes
    .filter((c) => c.niveauOrdre === classe.niveauOrdre + 1)
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  if (cibles.length === 0) return null;
  if (classe.serieId) {
    const memeSerie = cibles.find((c) => c.serieId === classe.serieId);
    if (memeSerie) return memeSerie;
  } else {
    const sansSerie = cibles.find((c) => c.serieId === null);
    if (sansSerie) return sansSerie;
  }
  return cibles[0] ?? null;
}

/** Vrai si aucune classe de l'établissement n'a un niveau supérieur (classe terminale). */
export function estDernierNiveau(classe: Pick<ClasseRef, 'niveauOrdre'>, classes: readonly ClasseRef[]): boolean {
  return classes.every((c) => c.niveauOrdre <= classe.niveauOrdre);
}

export interface PropositionReinscription {
  reinscrire: boolean;
  /** Identifiant de la classe d'accueil dans le modèle de l'année suivante (classe clonée). */
  classeCibleId: string | null;
}

/**
 * Action de réinscription proposée à partir de la décision de fin d'année :
 * - exclusion → sortie ;
 * - redouble → même classe ;
 * - admis / passage conditionnel / décision manuelle → classe du niveau suivant
 *   (ou sortie si aucune classe suivante n'existe).
 */
export function propositionReinscription(
  decision: Decision | null,
  classeActuelleId: string,
  classeSuivanteId: string | null,
): PropositionReinscription {
  if (decision === 'exclusion') return { reinscrire: false, classeCibleId: null };
  if (decision === 'redouble') return { reinscrire: true, classeCibleId: classeActuelleId };
  if (classeSuivanteId === null) return { reinscrire: false, classeCibleId: null };
  return { reinscrire: true, classeCibleId: classeSuivanteId };
}

/**
 * Statut de l'ancienne inscription lorsqu'un élève n'est pas réinscrit :
 * exclusion → « exclu » ; admis en classe terminale → « diplome » ; sinon inchangé (null).
 */
export function statutSortieCloture(
  decision: Decision | null,
  terminal: boolean,
): 'exclu' | 'diplome' | null {
  if (decision === 'exclusion') return 'exclu';
  if (decision === 'admis' && terminal) return 'diplome';
  return null;
}
