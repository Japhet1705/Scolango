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

/** Matricule lisible : `MAT-26-0001` (deux derniers chiffres de l'année de début). */
export function formatMatricule(anneeDebut: number, sequence: number): string {
  const suffixe = String(Math.abs(Math.trunc(anneeDebut)) % 100).padStart(2, '0');
  return `MAT-${suffixe}-${String(Math.max(1, Math.trunc(sequence))).padStart(4, '0')}`;
}

/** Numéro de reçu : `REC-2026-00001`. */
export function formatRecu(annee: number, sequence: number): string {
  const anneeStr = String(Math.trunc(annee)).padStart(4, '0');
  return `REC-${anneeStr}-${String(Math.max(1, Math.trunc(sequence))).padStart(5, '0')}`;
}
