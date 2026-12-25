import { describe, expect, it } from 'vitest';
import {
  anneeSuivanteLibelle,
  classeSuivanteProposee,
  clotureSchema,
  decalerDateUnAn,
  estDernierNiveau,
  propositionReinscription,
  proposerAnneeSuivante,
  statistiquesMoyennes,
  statutSortieCloture,
  LIBELLES_DECISION,
  DECISIONS,
  type ClasseRef,
} from './index.js';

describe('statistiquesMoyennes', () => {
  it('renvoie des valeurs nulles quand aucun élève n’est évalué', () => {
    expect(statistiquesMoyennes([])).toEqual({
      effectif: 0,
      evalues: 0,
      moyenne: null,
      min: null,
      max: null,
      tauxReussite: null,
      mentions: {},
    });
    expect(statistiquesMoyennes([null, null])).toMatchObject({ effectif: 2, evalues: 0, moyenne: null, tauxReussite: null });
  });

  it('calcule moyenne, min, max, taux de réussite et mentions en ignorant les null', () => {
    const stats = statistiquesMoyennes([12, 8, null, 15.5, 10]);
    expect(stats.effectif).toBe(5);
    expect(stats.evalues).toBe(4);
    expect(stats.moyenne).toBe(11.38);
    expect(stats.min).toBe(8);
    expect(stats.max).toBe(15.5);
    expect(stats.tauxReussite).toBe(75);
    expect(stats.mentions).toEqual({ 'Assez Bien': 1, Insuffisant: 1, Bien: 1, Passable: 1 });
  });

  it('respecte un seuil de réussite personnalisé', () => {
    const stats = statistiquesMoyennes([9, 13, 16], { seuil: 12 });
    expect(stats.tauxReussite).toBe(66.67);
  });

  it('classe 16 en « Très Bien » et 10 en « Passable »', () => {
    const stats = statistiquesMoyennes([16, 10, 0]);
    expect(stats.mentions).toEqual({ 'Très Bien': 1, Passable: 1, Insuffisant: 1 });
  });
});

describe('decalerDateUnAn', () => {
  it('décale une date d’un an', () => {
    expect(decalerDateUnAn(new Date('2025-09-15T00:00:00.000Z')).toISOString()).toBe('2026-09-15T00:00:00.000Z');
    expect(decalerDateUnAn(new Date('2026-06-30T00:00:00.000Z')).toISOString()).toBe('2027-06-30T00:00:00.000Z');
  });

  it('ramène le 29 février au 28 les années non bissextiles', () => {
    expect(decalerDateUnAn(new Date('2024-02-29T00:00:00.000Z')).toISOString()).toBe('2025-02-28T00:00:00.000Z');
    expect(decalerDateUnAn(new Date('2027-02-28T00:00:00.000Z')).toISOString()).toBe('2028-02-28T00:00:00.000Z');
  });
});

describe('anneeSuivanteLibelle', () => {
  it('incrémente un libellé AAAA-AAAA', () => {
    expect(anneeSuivanteLibelle('2025-2026')).toBe('2026-2027');
    expect(anneeSuivanteLibelle(' 2025 - 2026 ')).toBe('2026-2027');
  });

  it('renvoie null pour un libellé non reconnu', () => {
    expect(anneeSuivanteLibelle('2025-2027')).toBeNull();
    expect(anneeSuivanteLibelle('2025')).toBeNull();
    expect(anneeSuivanteLibelle('Année 2025-2026')).toBeNull();
  });
});

describe('proposerAnneeSuivante', () => {
  it('propose le libellé et les dates décalés d’un an', () => {
    const proposition = proposerAnneeSuivante({
      libelle: '2025-2026',
      dateDebut: new Date('2025-09-15T00:00:00.000Z'),
      dateFin: new Date('2026-06-30T00:00:00.000Z'),
    });
    expect(proposition.libelle).toBe('2026-2027');
    expect(proposition.dateDebut.toISOString()).toBe('2026-09-15T00:00:00.000Z');
    expect(proposition.dateFin.toISOString()).toBe('2027-06-30T00:00:00.000Z');
  });

  it('retombe sur les dates quand le libellé est libre', () => {
    const proposition = proposerAnneeSuivante({
      libelle: 'Année pilote',
      dateDebut: new Date('2025-09-15T00:00:00.000Z'),
      dateFin: new Date('2026-06-30T00:00:00.000Z'),
    });
    expect(proposition.libelle).toBe('2026-2027');
  });
});

const CLASSES: ClasseRef[] = [
  { id: 'c6a', nom: '6e A', niveauOrdre: 1, serieId: null },
  { id: 'c5b', nom: '5e B', niveauOrdre: 2, serieId: null },
  { id: 'c5a', nom: '5e A', niveauOrdre: 2, serieId: null },
  { id: 'c2c', nom: '2nde C', niveauOrdre: 5, serieId: 'serieC' },
  { id: 'c2d', nom: '2nde D', niveauOrdre: 5, serieId: 'serieD' },
  { id: 'c1c', nom: '1ère C', niveauOrdre: 6, serieId: 'serieC' },
  { id: 'c1a', nom: '1ère A', niveauOrdre: 6, serieId: 'serieA' },
  { id: 'ctd', nom: 'Tle D', niveauOrdre: 7, serieId: 'serieD' },
];

describe('classeSuivanteProposee', () => {
  it('propose la classe du niveau suivant, choix alphabétique sans série', () => {
    const suivante = classeSuivanteProposee(CLASSES[0]!, CLASSES);
    expect(suivante?.id).toBe('c5a');
    expect(suivante?.nom).toBe('5e A');
  });

  it('préfère la même série', () => {
    const suivante = classeSuivanteProposee(CLASSES[3]!, CLASSES);
    expect(suivante?.id).toBe('c1c');
  });

  it('prend une autre série du niveau suivant si la série n’existe pas', () => {
    const suivante = classeSuivanteProposee(CLASSES[4]!, CLASSES);
    expect(suivante?.id).toBe('c1a');
  });

  it('renvoie null quand aucune classe du niveau suivant n’existe', () => {
    expect(classeSuivanteProposee(CLASSES[1]!, CLASSES)).toBeNull();
    expect(classeSuivanteProposee(CLASSES[7]!, CLASSES)).toBeNull();
  });
});

describe('estDernierNiveau', () => {
  it('reconnaît la classe au niveau le plus élevé', () => {
    expect(estDernierNiveau(CLASSES[7]!, CLASSES)).toBe(true);
    expect(estDernierNiveau(CLASSES[0]!, CLASSES)).toBe(false);
  });
});

describe('propositionReinscription', () => {
  it('sort l’élève exclu', () => {
    expect(propositionReinscription('exclusion', 'c6a', 'c5a')).toEqual({ reinscrire: false, classeCibleId: null });
  });

  it('réinscrit le redoublant dans la même classe', () => {
    expect(propositionReinscription('redouble', 'c6a', 'c5a')).toEqual({ reinscrire: true, classeCibleId: 'c6a' });
  });

  it('réinscrit un admis ou un passage conditionnel dans la classe suivante', () => {
    expect(propositionReinscription('admis', 'c6a', 'c5a')).toEqual({ reinscrire: true, classeCibleId: 'c5a' });
    expect(propositionReinscription('passage_conditionnel', 'c6a', 'c5a')).toEqual({ reinscrire: true, classeCibleId: 'c5a' });
  });

  it('ne réinscrit pas quand aucune classe suivante n’est proposée', () => {
    expect(propositionReinscription('admis', 'ctd', null)).toEqual({ reinscrire: false, classeCibleId: null });
    expect(propositionReinscription(null, 'c5b', null)).toEqual({ reinscrire: false, classeCibleId: null });
  });

  it('propose la classe suivante pour une décision manuelle', () => {
    expect(propositionReinscription(null, 'c6a', 'c5a')).toEqual({ reinscrire: true, classeCibleId: 'c5a' });
  });
});

describe('statutSortieCloture', () => {
  it('motive la sortie selon la décision et le niveau terminal', () => {
    expect(statutSortieCloture('exclusion', false)).toBe('exclu');
    expect(statutSortieCloture('admis', true)).toBe('diplome');
    expect(statutSortieCloture('admis', false)).toBeNull();
    expect(statutSortieCloture('passage_conditionnel', true)).toBeNull();
    expect(statutSortieCloture(null, true)).toBeNull();
  });
});

describe('libellés des décisions', () => {
  it('couvre les quatre décisions', () => {
    expect(DECISIONS).toHaveLength(4);
    for (const decision of DECISIONS) expect(LIBELLES_DECISION[decision]).toBeTruthy();
  });
});

describe('clotureSchema', () => {
  const base = {
    anneeSuivante: { libelle: '2026-2027', dateDebut: '2026-09-15', dateFin: '2027-06-30' },
    eleves: [{ inscriptionId: 'ins1', decision: 'admis', reinscrire: true, classeCibleId: 'c5a' }],
  };

  it('accepte une clôture valide', () => {
    expect(clotureSchema.safeParse(base).success).toBe(true);
    expect(clotureSchema.safeParse({ ...base, eleves: [] }).success).toBe(true);
    expect(
      clotureSchema.safeParse({
        ...base,
        eleves: [{ inscriptionId: 'ins1', decision: null, reinscrire: false }],
        periodes: [{ nom: '1er trimestre', type: 'trimestre', ordre: 1, dateDebut: '2026-09-15', dateFin: '2026-12-05' }],
      }).success,
    ).toBe(true);
  });

  it('refuse une réinscription sans classe cible', () => {
    const resultat = clotureSchema.safeParse({
      ...base,
      eleves: [{ inscriptionId: 'ins1', reinscrire: true }],
    });
    expect(resultat.success).toBe(false);
    expect(resultat.error?.issues[0]?.message).toContain('classe de réinscription');
  });

  it('refuse une classe cible sans réinscription', () => {
    expect(
      clotureSchema.safeParse({ ...base, eleves: [{ inscriptionId: 'ins1', reinscrire: false, classeCibleId: 'c5a' }] }).success,
    ).toBe(false);
  });

  it('refuse un élève en double', () => {
    const resultat = clotureSchema.safeParse({
      ...base,
      eleves: [
        { inscriptionId: 'ins1', reinscrire: false },
        { inscriptionId: 'ins1', reinscrire: false },
      ],
    });
    expect(resultat.success).toBe(false);
    expect(resultat.error?.issues[0]?.message).toContain('plusieurs fois');
  });

  it('refuse des dates d’année incohérentes', () => {
    const resultat = clotureSchema.safeParse({
      ...base,
      anneeSuivante: { libelle: '2026-2027', dateDebut: '2027-06-30', dateFin: '2026-09-15' },
    });
    expect(resultat.success).toBe(false);
  });

  it('refuse deux périodes de même ordre ou une période mal datée', () => {
    const memeOrdre = clotureSchema.safeParse({
      ...base,
      periodes: [
        { nom: 'T1', type: 'trimestre', ordre: 1 },
        { nom: 'T2', type: 'trimestre', ordre: 1 },
      ],
    });
    expect(memeOrdre.success).toBe(false);
    const mauvaiseDate = clotureSchema.safeParse({
      ...base,
      periodes: [{ nom: 'T1', type: 'trimestre', ordre: 1, dateDebut: '2026-12-05', dateFin: '2026-09-15' }],
    });
    expect(mauvaiseDate.success).toBe(false);
  });
});
