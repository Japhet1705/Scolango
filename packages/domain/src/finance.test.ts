import { describe, expect, it } from 'vitest';
import {
  formatMatricule,
  formatRecu,
  LIBELLES_MODE_PAIEMENT,
  LIBELLES_STATUT_ECHEANCE,
  LIBELLES_TYPE_PAIEMENT,
  MODES_PAIEMENT,
  montantDu,
  montantEnLettres,
  montantFacture,
  montantRemise,
  nombreEnLettres,
  solde,
  statutEcheance,
  statutSolde,
  TYPES_PAIEMENT,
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

describe('libellés de paiement', () => {
  it('couvre chaque mode et chaque type de paiement', () => {
    for (const mode of MODES_PAIEMENT) expect(LIBELLES_MODE_PAIEMENT[mode]).toBeTruthy();
    for (const type of TYPES_PAIEMENT) expect(LIBELLES_TYPE_PAIEMENT[type]).toBeTruthy();
    expect(LIBELLES_MODE_PAIEMENT.Especes).toBe('Espèces');
    expect(LIBELLES_TYPE_PAIEMENT.scolarite).toBe('Scolarité');
  });
});

describe('statutEcheance', () => {
  const echeance = { montant: 80_000, dateLimite: '2026-01-15' };

  it('est payée quand le montant reçu couvre l’échéance', () => {
    expect(statutEcheance(echeance, 80_000, '2026-03-01')).toBe('payee');
    expect(statutEcheance(echeance, 90_000, '2025-12-01')).toBe('payee');
  });

  it('est en retard quand la date limite est dépassée sans paiement complet', () => {
    expect(statutEcheance(echeance, 0, '2026-01-16')).toBe('en_retard');
    expect(statutEcheance(echeance, 40_000, '2026-03-01')).toBe('en_retard');
  });

  it('est partielle quand un paiement partiel est reçu avant la date limite', () => {
    expect(statutEcheance(echeance, 40_000, '2026-01-15')).toBe('partielle');
  });

  it('est à venir sans paiement avant la date limite', () => {
    expect(statutEcheance(echeance, 0, '2025-12-01')).toBe('a_venir');
  });

  it('traite une échéance nulle comme payée', () => {
    expect(statutEcheance({ montant: 0, dateLimite: '2026-01-15' }, 0, '2026-03-01')).toBe('payee');
    expect(LIBELLES_STATUT_ECHEANCE.en_retard).toBe('En retard');
  });
});

describe('nombreEnLettres', () => {
  it('écrit les unités et les dizaines irrégulières', () => {
    expect(nombreEnLettres(0)).toBe('zéro');
    expect(nombreEnLettres(1)).toBe('un');
    expect(nombreEnLettres(17)).toBe('dix-sept');
    expect(nombreEnLettres(21)).toBe('vingt et un');
    expect(nombreEnLettres(61)).toBe('soixante et un');
    expect(nombreEnLettres(70)).toBe('soixante-dix');
    expect(nombreEnLettres(71)).toBe('soixante et onze');
    expect(nombreEnLettres(80)).toBe('quatre-vingts');
    expect(nombreEnLettres(81)).toBe('quatre-vingt-un');
    expect(nombreEnLettres(90)).toBe('quatre-vingt-dix');
    expect(nombreEnLettres(91)).toBe('quatre-vingt-onze');
    expect(nombreEnLettres(99)).toBe('quatre-vingt-dix-neuf');
  });

  it('accorde « cent » et « vingt » correctement', () => {
    expect(nombreEnLettres(100)).toBe('cent');
    expect(nombreEnLettres(101)).toBe('cent un');
    expect(nombreEnLettres(180)).toBe('cent quatre-vingts');
    expect(nombreEnLettres(200)).toBe('deux cents');
    expect(nombreEnLettres(201)).toBe('deux cent un');
    expect(nombreEnLettres(280)).toBe('deux cent quatre-vingts');
  });

  it('gère les milliers sans « un » devant mille', () => {
    expect(nombreEnLettres(1_000)).toBe('mille');
    expect(nombreEnLettres(1_001)).toBe('mille un');
    expect(nombreEnLettres(2_000)).toBe('deux mille');
    expect(nombreEnLettres(80_000)).toBe('quatre-vingt mille');
    expect(nombreEnLettres(200_000)).toBe('deux cent mille');
    expect(nombreEnLettres(250_000)).toBe('deux cent cinquante mille');
  });

  it('gère les millions et milliards', () => {
    expect(nombreEnLettres(1_000_000)).toBe('un million');
    expect(nombreEnLettres(2_000_000)).toBe('deux millions');
    expect(nombreEnLettres(201_000_000)).toBe('deux cent un millions');
    expect(nombreEnLettres(2_500_000)).toBe('deux millions cinq cent mille');
    expect(nombreEnLettres(1_234_567)).toBe('un million deux cent trente-quatre mille cinq cent soixante-sept');
    expect(nombreEnLettres(1_000_000_000)).toBe('un milliard');
  });

  it('formate un montant en lettres pour un reçu', () => {
    expect(montantEnLettres(250_000)).toBe('deux cent cinquante mille francs CFA');
    expect(montantEnLettres(12.6)).toBe('treize francs CFA');
  });

  it('retombe sur les chiffres au-delà de l’échelle gérée', () => {
    expect(nombreEnLettres(1_500_000_000_000)).toBe('1500000000000');
  });
});
