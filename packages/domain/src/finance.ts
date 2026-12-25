/**
 * Règles financières : montant dû, remises, solde, numérotation.
 * Montants en unité entière de la devise de l'école (FCFA par défaut).
 */

export type TypeRemise = 'montant' | 'pourcentage';

export interface RemiseAppliquee {
  type: TypeRemise;
  valeur: number;
  /** Une remise inactive n'est jamais déduite. */
  actif?: boolean;
}

export interface FraisEleve {
  montantInscription: number;
  montantScolarite: number;
  remises?: readonly RemiseAppliquee[];
}

export interface PaiementValide {
  montant: number;
  statut?: 'valide' | 'annule';
}

export type StatutSolde = 'solde' | 'partiel' | 'impaye' | 'trop_percu';

/** Total facturé avant remise. */
export function montantFacture(frais: Pick<FraisEleve, 'montantInscription' | 'montantScolarite'>): number {
  return Math.max(0, frais.montantInscription) + Math.max(0, frais.montantScolarite);
}

/**
 * Montant d'une remise, plafonné au total facturé.
 * Une remise en pourcentage s'applique au total inscription + scolarité.
 */
export function montantRemise(
  frais: Pick<FraisEleve, 'montantInscription' | 'montantScolarite'>,
  remise: RemiseAppliquee,
): number {
  if (remise.actif === false) return 0;
  const total = montantFacture(frais);
  if (!Number.isFinite(remise.valeur) || remise.valeur <= 0) return 0;
  const brut = remise.type === 'pourcentage' ? (total * remise.valeur) / 100 : remise.valeur;
  return Math.min(Math.round(brut), total);
}

/** Montant net dû par l'élève : facturé − remises actives (jamais négatif). */
export function montantDu(frais: FraisEleve): number {
  const total = montantFacture(frais);
  let remises = 0;
  for (const remise of frais.remises ?? []) remises += montantRemise(frais, remise);
  return Math.max(0, total - Math.min(remises, total));
}

/** Somme des paiements valides ; les paiements annulés sont ignorés. */
export function totalPaye(paiements: readonly PaiementValide[]): number {
  let total = 0;
  for (const p of paiements) {
    if (p.statut === 'annule') continue;
    if (Number.isFinite(p.montant) && p.montant > 0) total += p.montant;
  }
  return total;
}

/** Solde restant : montant dû − paiements valides. Négatif en cas de trop-perçu. */
export function solde(frais: FraisEleve, paiements: readonly PaiementValide[]): number {
  return montantDu(frais) - totalPaye(paiements);
}

export function statutSolde(frais: FraisEleve, paiements: readonly PaiementValide[]): StatutSolde {
  const du = montantDu(frais);
  const paye = totalPaye(paiements);
  if (paye <= 0 && du > 0) return 'impaye';
  if (paye > du) return 'trop_percu';
  if (paye === du) return 'solde';
  return 'partiel';
}

/** Taux d'encaissement en pourcentage (0 à 100, une décimale). */
export function tauxRecouvrement(facture: number, encaisse: number): number {
  if (!Number.isFinite(facture) || facture <= 0) return 0;
  const taux = (encaisse / facture) * 100;
  return Math.round(Math.max(0, Math.min(100, taux)) * 10) / 10;
}

/** Préfixe de numérotation normalisé (majuscules, 1 à 8 lettres/chiffres) ou défaut. */
function normaliserPrefixe(prefixe: string | undefined, defaut: string): string {
  const propre = (prefixe ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return propre.length > 0 ? propre : defaut;
}

/** Matricule lisible : `MAT-26-0001` par défaut (préfixe réglable par établissement). */
export function formatMatricule(anneeDebut: number, sequence: number, prefixe = 'MAT'): string {
  const suffixe = String(Math.abs(Math.trunc(anneeDebut)) % 100).padStart(2, '0');
  return `${normaliserPrefixe(prefixe, 'MAT')}-${suffixe}-${String(Math.max(1, Math.trunc(sequence))).padStart(4, '0')}`;
}

/** Numéro de reçu : `REC-2026-00001` par défaut (préfixe réglable par établissement). */
export function formatRecu(annee: number, sequence: number, prefixe = 'REC'): string {
  const anneeStr = String(Math.trunc(annee)).padStart(4, '0');
  return `${normaliserPrefixe(prefixe, 'REC')}-${anneeStr}-${String(Math.max(1, Math.trunc(sequence))).padStart(5, '0')}`;
}

// ─── Libellés et statuts d'encaissement ─────────────────────────────────────

export const MODES_PAIEMENT = ['Wave', 'OrangeMoney', 'MTN', 'Especes', 'Cheque', 'Virement'] as const;
export type ModePaiement = (typeof MODES_PAIEMENT)[number];

export const LIBELLES_MODE_PAIEMENT: Record<ModePaiement, string> = {
  Wave: 'Wave',
  OrangeMoney: 'Orange Money',
  MTN: 'MTN Mobile Money',
  Especes: 'Espèces',
  Cheque: 'Chèque',
  Virement: 'Virement',
};

export const TYPES_PAIEMENT = ['inscription', 'scolarite', 'autre'] as const;
export type TypePaiement = (typeof TYPES_PAIEMENT)[number];

export const LIBELLES_TYPE_PAIEMENT: Record<TypePaiement, string> = {
  inscription: 'Inscription',
  scolarite: 'Scolarité',
  autre: 'Autre',
};

export type StatutEcheance = 'payee' | 'partielle' | 'en_retard' | 'a_venir';

export const LIBELLES_STATUT_ECHEANCE: Record<StatutEcheance, string> = {
  payee: 'Payée',
  partielle: 'Partielle',
  en_retard: 'En retard',
  a_venir: 'À venir',
};

/**
 * Statut d'une échéance : payée quand le montant reçu couvre l'échéance,
 * en retard quand la date limite est dépassée, partielle sinon si un
 * paiement partiel est déjà enregistré.
 */
export function statutEcheance(
  echeance: { montant: number; dateLimite: string },
  paye: number,
  aujourdHui: string,
): StatutEcheance {
  const montant = Math.max(0, echeance.montant);
  if (montant === 0 || paye >= montant) return 'payee';
  if (aujourdHui > echeance.dateLimite) return 'en_retard';
  return paye > 0 ? 'partielle' : 'a_venir';
}

// ─── Montants en lettres (reçus) ────────────────────────────────────────────

const UNITES_0_19 = [
  'zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf',
  'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf',
];
const DIZAINES_MOTS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

function deuxChiffresEnLettres(n: number, final = true): string {
  if (n < 20) return UNITES_0_19[n] ?? '';
  const dizaine = Math.floor(n / 10);
  const unite = n % 10;
  const base = DIZAINES_MOTS[dizaine] ?? '';
  if (dizaine === 7 || dizaine === 9) {
    const reste = 10 + unite;
    if (reste === 11 && dizaine === 7) return 'soixante et onze';
    return `${base}-${UNITES_0_19[reste]}`;
  }
  if (unite === 0) return dizaine === 8 ? (final ? 'quatre-vingts' : 'quatre-vingt') : base;
  if (unite === 1 && dizaine !== 8) return `${base} et un`;
  return `${base}-${UNITES_0_19[unite]}`;
}

/** 0..999 en lettres, sans « s » final à « cent » (géré par l'appelant). */
function centainesEnLettres(n: number, final = true): string {
  const centaines = Math.floor(n / 100);
  const reste = n % 100;
  if (centaines === 0) return deuxChiffresEnLettres(reste, final);
  const tete = centaines === 1 ? 'cent' : `${UNITES_0_19[centaines]} cent`;
  return reste === 0 ? tete : `${tete} ${deuxChiffresEnLettres(reste, final)}`;
}

/**
 * 0..999 ; `plurielCents` autorise « deux cents » quand le groupe se termine,
 * `final` autorise le « s » de « quatre-vingts » (jamais devant « mille »).
 */
function groupeEnLettres(n: number, plurielCents: boolean, final = true): string {
  if (n >= 200 && n % 100 === 0) return `${centainesEnLettres(n, final)}${plurielCents ? 's' : ''}`;
  return centainesEnLettres(n, final);
}

/** Écrit un entier positif en toutes lettres selon les règles françaises. */
export function nombreEnLettres(valeur: number): string {
  const n = Math.round(Math.abs(valeur));
  if (n === 0) return 'zéro';
  if (n > 999_999_999_999) return String(Math.round(valeur));
  const echelles: Array<{ valeur: number; mot: string; plurielCents: boolean }> = [
    { valeur: 1_000_000_000, mot: 'milliard', plurielCents: true },
    { valeur: 1_000_000, mot: 'million', plurielCents: true },
    { valeur: 1_000, mot: 'mille', plurielCents: false },
  ];
  const morceaux: string[] = [];
  let reste = n;
  for (const echelle of echelles) {
    const compte = Math.floor(reste / echelle.valeur);
    reste %= echelle.valeur;
    if (compte === 0) continue;
    if (echelle.mot === 'mille') {
      morceaux.push(compte === 1 ? 'mille' : `${groupeEnLettres(compte, false, false)} mille`);
    } else {
      morceaux.push(`${groupeEnLettres(compte, echelle.plurielCents)} ${echelle.mot}${compte > 1 ? 's' : ''}`);
    }
  }
  if (reste > 0) morceaux.push(groupeEnLettres(reste, true));
  return morceaux.join(' ');
}

/** Montant en lettres pour un reçu : « deux cent cinquante mille francs CFA ». */
export function montantEnLettres(montant: number, devise = 'francs CFA'): string {
  return `${nombreEnLettres(montant)} ${devise}`;
}
