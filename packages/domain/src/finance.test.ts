import { describe, expect, it } from 'vitest';
import {
  formatMatricule,
  formatRecu,
  montantDu,
  montantFacture,
  montantRemise,
  solde,
  statutSolde,
  tauxRecouvrement,
  totalPaye,
  type FraisEleve,
} from './finance';

const frais: FraisEleve = { montantInscription: 30_000, montantScolarite: 270_000 };

describe('montantFacture', () => {
  it('additionne inscription et scolarité', () => {
    expect(montantFacture(frais)).toBe(300_000);
  });

  it('ignore les montants négatifs', () => {
    expect(montantFacture({ montantInscription: -10_000, montantScolarite: 100_000 })).toBe(100_000);
  });
});

describe('montantRemise', () => {
  it('applique une remise en montant', () => {
    expect(montantRemise(frais, { type: 'montant', valeur: 50_000 })).toBe(50_000);
  });

  it('applique une remise en pourcentage sur le total', () => {
    expect(montantRemise(frais, { type: 'pourcentage', valeur: 10 })).toBe(30_000);
  });

  it('plafonne la remise au total facturé', () => {
    expect(montantRemise(frais, { type: 'montant', valeur: 999_000 })).toBe(300_000);
    expect(montantRemise(frais, { type: 'pourcentage', valeur: 250 })).toBe(300_000);
  });

  it('ignore une remise inactive, nulle ou négative', () => {
    expect(montantRemise(frais, { type: 'montant', valeur: 50_000, actif: false })).toBe(0);
    expect(montantRemise(frais, { type: 'montant', valeur: 0 })).toBe(0);
    expect(montantRemise(frais, { type: 'pourcentage', valeur: -5 })).toBe(0);
    expect(montantRemise(frais, { type: 'montant', valeur: Number.NaN })).toBe(0);
  });
});

describe('montantDu', () => {
  it('renvoie le total sans remise', () => {
    expect(montantDu(frais)).toBe(300_000);
  });

  it('déduit plusieurs remises actives', () => {
    expect(
      montantDu({
        ...frais,
        remises: [
          { type: 'montant', valeur: 20_000 },
          { type: 'pourcentage', valeur: 10 },
          { type: 'montant', valeur: 999_999, actif: false },
        ],
      }),
    ).toBe(300_000 - 20_000 - 30_000);
  });

  it('ne descend jamais sous zéro', () => {
    expect(
      montantDu({
        ...frais,
        remises: [
          { type: 'montant', valeur: 200_000 },
          { type: 'pourcentage', valeur: 80 },
        ],
      }),
    ).toBe(0);
  });
});

describe('totalPaye et solde', () => {
  it('somme les paiements valides et ignore les annulés', () => {
    expect(
      totalPaye([
        { montant: 50_000 },
        { montant: 25_000, statut: 'valide' },
        { montant: 100_000, statut: 'annule' },
        { montant: -5_000 },
      ]),
    ).toBe(75_000);
  });

  it('calcule le solde restant', () => {
    expect(solde(frais, [{ montant: 120_000 }])).toBe(180_000);
    expect(solde(frais, [{ montant: 300_000 }])).toBe(0);
  });

  it('calcule un solde négatif en cas de trop-perçu', () => {
    expect(solde(frais, [{ montant: 320_000 }])).toBe(-20_000);
  });
});

describe('statutSolde', () => {
  it('impayé si aucun paiement', () => {
    expect(statutSolde(frais, [])).toBe('impaye');
  });

  it('partiel si une partie seulement est payée', () => {
    expect(statutSolde(frais, [{ montant: 100_000 }])).toBe('partiel');
  });

  it('soldé si le montant dû est atteint', () => {
    expect(statutSolde(frais, [{ montant: 300_000 }])).toBe('solde');
  });

  it('trop-perçu au-delà du montant dû', () => {
    expect(statutSolde(frais, [{ montant: 310_000 }])).toBe('trop_percu');
  });

  it('considère un élève sans frais comme soldé', () => {
    expect(statutSolde({ montantInscription: 0, montantScolarite: 0 }, [])).toBe('solde');
  });

  it('ignore un paiement annulé dans le statut', () => {
    expect(statutSolde(frais, [{ montant: 300_000, statut: 'annule' }])).toBe('impaye');
  });
});

describe('tauxRecouvrement', () => {
  it('renvoie un pourcentage à une décimale', () => {
    expect(tauxRecouvrement(300_000, 150_000)).toBe(50);
    expect(tauxRecouvrement(300_000, 100_000)).toBe(33.3);
  });

  it('borne le taux entre 0 et 100', () => {
    expect(tauxRecouvrement(300_000, 500_000)).toBe(100);
    expect(tauxRecouvrement(300_000, -10)).toBe(0);
  });

  it('renvoie 0 si la facture est nulle ou invalide', () => {
    expect(tauxRecouvrement(0, 100)).toBe(0);
    expect(tauxRecouvrement(Number.NaN, 100)).toBe(0);
  });
});

describe('numérotation', () => {
  it('formate le matricule avec les deux derniers chiffres de l’année', () => {
    expect(formatMatricule(2026, 1)).toBe('MAT-26-0001');
    expect(formatMatricule(2025, 42)).toBe('MAT-25-0042');
    expect(formatMatricule(2030, 12345)).toBe('MAT-30-12345');
  });

  it('protège contre les séquences invalides', () => {
    expect(formatMatricule(2026, 0)).toBe('MAT-26-0001');
    expect(formatMatricule(2026, -3)).toBe('MAT-26-0001');
  });

  it('formate le numéro de reçu', () => {
    expect(formatRecu(2026, 1)).toBe('REC-2026-00001');
    expect(formatRecu(2026, 1000)).toBe('REC-2026-01000');
    expect(formatRecu(2026, 0)).toBe('REC-2026-00001');
  });
});
