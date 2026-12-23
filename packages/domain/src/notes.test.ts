import { describe, expect, it } from 'vitest';
import {
  arrondi2,
  calculerClassement,
  calculerMoyenneAnnuelle,
  calculerMoyenneGenerale,
  calculerMoyenneMatiere,
  calculerRang,
  decisionFinAnnee,
  mention,
  SEUILS_DECISION_DEFAUT,
  type MatiereNotes,
  type NoteBrute,
} from './notes';

describe('arrondi2', () => {
  it('arrondit à deux décimales sans dérive binaire', () => {
    expect(arrondi2(15.005)).toBe(15.01);
    expect(arrondi2(11.333333)).toBe(11.33);
    expect(arrondi2(13.1666)).toBe(13.17);
    expect(arrondi2(12)).toBe(12);
  });
});

describe('calculerMoyenneMatiere', () => {
  it('renvoie null si la matière n’a aucune note', () => {
    expect(calculerMoyenneMatiere([])).toBeNull();
  });

  it('renvoie null si toutes les notes sont hors barème', () => {
    expect(
      calculerMoyenneMatiere([
        { type: 'devoir', valeur: -1 },
        { type: 'devoir', valeur: 21 },
        { type: 'devoir', valeur: Number.NaN },
      ]),
    ).toBeNull();
  });

  it('calcule la moyenne de devoirs seuls', () => {
    const notes: NoteBrute[] = [
      { type: 'interro1', valeur: 12 },
      { type: 'interro2', valeur: 14 },
      { type: 'devoir', valeur: 16 },
    ];
    const r = calculerMoyenneMatiere(notes);
    expect(r).not.toBeNull();
    expect(r?.moyenne).toBe(14);
    expect(r?.moyenneDevoirs).toBe(14);
    expect(r?.moyenneCompositions).toBeNull();
    expect(r?.nombreNotes).toBe(3);
  });

  it('applique la formule (devoirs + 2 × compositions) / 3', () => {
    const r = calculerMoyenneMatiere([
      { type: 'devoir', valeur: 12 },
      { type: 'composition', valeur: 15 },
    ]);
    // (12 + 30) / 3 = 14
    expect(r?.moyenne).toBe(14);
    expect(r?.moyenneDevoirs).toBe(12);
    expect(r?.moyenneCompositions).toBe(15);
  });

  it('traite composition et examen comme des compositions', () => {
    const r = calculerMoyenneMatiere([
      { type: 'interro1', valeur: 8 },
      { type: 'composition', valeur: 10 },
      { type: 'examen', valeur: 16 },
    ]);
    // devoirs = 8 ; compositions = 13 ; (8 + 26) / 3 = 11.33
    expect(r?.moyenne).toBe(11.33);
    expect(r?.moyenneCompositions).toBe(13);
  });

  it('utilise la composition comme moyenne si aucun devoir', () => {
    const r = calculerMoyenneMatiere([{ type: 'composition', valeur: 10 }]);
    expect(r?.moyenne).toBe(10);
    expect(r?.moyenneDevoirs).toBeNull();
  });

  it('ignore les notes hors barème sans rejeter les autres', () => {
    const r = calculerMoyenneMatiere([
      { type: 'devoir', valeur: 14 },
      { type: 'devoir', valeur: 25 },
    ]);
    expect(r?.moyenne).toBe(14);
    expect(r?.nombreNotes).toBe(1);
  });

  it('accepte les bornes 0 et 20', () => {
    const r = calculerMoyenneMatiere([
      { type: 'devoir', valeur: 0 },
      { type: 'composition', valeur: 20 },
    ]);
    // (0 + 40) / 3 = 13.33
    expect(r?.moyenne).toBe(13.33);
  });
});

describe('calculerMoyenneGenerale', () => {
  const matieres: MatiereNotes[] = [
    {
      matiereId: 'maths',
      nom: 'Mathématiques',
      coefficient: 4,
      notes: [
        { type: 'devoir', valeur: 12 },
        { type: 'composition', valeur: 15 },
      ],
    },
    {
      matiereId: 'francais',
      nom: 'Français',
      coefficient: 3,
      notes: [{ type: 'composition', valeur: 10 }],
    },
    {
      matiereId: 'eps',
      nom: 'EPS',
      coefficient: 1,
      notes: [{ type: 'devoir', valeur: 16 }],
    },
  ];

  it('renvoie null si aucune matière n’a de note', () => {
    const r = calculerMoyenneGenerale([{ matiereId: 'x', coefficient: 2, notes: [] }]);
    expect(r.moyenne).toBeNull();
    expect(r.totalCoefficients).toBe(0);
    expect(r.totalPoints).toBe(0);
    expect(r.matieres).toHaveLength(0);
  });

  it('pondère par les coefficients et détaille les matières', () => {
    const r = calculerMoyenneGenerale(matieres);
    // maths 14×4 = 56 ; français 10×3 = 30 ; eps 16×1 = 16 → 102 / 8 = 12.75
    expect(r.moyenne).toBe(12.75);
    expect(r.totalCoefficients).toBe(8);
    expect(r.totalPoints).toBe(102);
    expect(r.matieres).toHaveLength(3);
    expect(r.matieres[0]).toMatchObject({
      matiereId: 'maths',
      nom: 'Mathématiques',
      coefficient: 4,
      moyenne: 14,
      points: 56,
      nombreNotes: 2,
    });
  });

  it('exclut les matières sans note au lieu de les compter 0', () => {
    const r = calculerMoyenneGenerale([
      ...matieres,
      { matiereId: 'philo', coefficient: 2, notes: [] },
    ]);
    expect(r.moyenne).toBe(12.75);
    expect(r.totalCoefficients).toBe(8);
    expect(r.matieres.map((m) => m.matiereId)).not.toContain('philo');
  });

  it('ignore les coefficients nuls ou négatifs', () => {
    const r = calculerMoyenneGenerale([
      { matiereId: 'a', coefficient: 0, notes: [{ type: 'devoir', valeur: 20 }] },
      { matiereId: 'b', coefficient: -2, notes: [{ type: 'devoir', valeur: 20 }] },
      { matiereId: 'c', coefficient: 2, notes: [{ type: 'devoir', valeur: 10 }] },
    ]);
    expect(r.moyenne).toBe(10);
    expect(r.totalCoefficients).toBe(2);
  });

  it('accepte une matière notée 0 (elle reste dans le calcul)', () => {
    const r = calculerMoyenneGenerale([
      { matiereId: 'a', coefficient: 2, notes: [{ type: 'devoir', valeur: 12 }] },
      { matiereId: 'b', coefficient: 2, notes: [{ type: 'devoir', valeur: 0 }] },
    ]);
    expect(r.moyenne).toBe(6);
    expect(r.matieres).toHaveLength(2);
  });
});

describe('calculerRang et calculerClassement', () => {
  it('gère les ex-aequo en rang de compétition', () => {
    const rangs = calculerClassement([
      { eleveId: 'a', moyenne: 15 },
      { eleveId: 'b', moyenne: 15 },
      { eleveId: 'c', moyenne: 12 },
      { eleveId: 'd', moyenne: 10 },
    ]);
    expect(rangs.map((r) => [r.eleveId, r.rang])).toEqual([
      ['a', 1],
      ['b', 1],
      ['c', 3],
      ['d', 4],
    ]);
  });

  it('place les élèves sans moyenne en fin de classement', () => {
    const rangs = calculerClassement([
      { eleveId: 'sans', moyenne: null },
      { eleveId: 'a', moyenne: 9 },
      { eleveId: 'b', moyenne: 14 },
    ]);
    expect(rangs.map((r) => r.eleveId)).toEqual(['b', 'a', 'sans']);
    expect(rangs[2]).toEqual({ eleveId: 'sans', moyenne: null, rang: null });
  });

  it('arrondit avant de comparer les moyennes', () => {
    expect(calculerRang(13.004, [13, 13.01, null])).toBe(2);
    expect(calculerRang(15, [15, 15, 15])).toBe(1);
  });

  it('renvoie un classement vide sans élèves', () => {
    expect(calculerClassement([])).toEqual([]);
  });
});

describe('mention', () => {
  it.each([
    [20, 'Très Bien'],
    [16, 'Très Bien'],
    [15.99, 'Bien'],
    [14, 'Bien'],
    [13.5, 'Assez Bien'],
    [12, 'Assez Bien'],
    [11, 'Passable'],
    [10, 'Passable'],
    [9.99, 'Insuffisant'],
    [0, 'Insuffisant'],
  ])('moyenne %s → %s', (moyenne, label) => {
    expect(mention(moyenne)).toBe(label);
  });

  it('accepte des seuils personnalisés non triés', () => {
    expect(
      mention(11, [
        { min: 8, label: 'Faible' },
        { min: 12, label: 'Correct' },
        { min: 15, label: 'Excellent' },
      ]),
    ).toBe('Faible');
  });

  it('retombe sur le dernier libellé si aucun seuil ne s’applique', () => {
    expect(mention(-1, [{ min: 5, label: 'Bas' }])).toBe('Bas');
  });
});

describe('calculerMoyenneAnnuelle', () => {
  it('renvoie null si aucune période n’est renseignée', () => {
    expect(calculerMoyenneAnnuelle([{ moyenne: null, coefficient: 1 }])).toBeNull();
  });

  it('fait la moyenne pondérée des périodes renseignées', () => {
    expect(
      calculerMoyenneAnnuelle([
        { moyenne: 12, coefficient: 1 },
        { moyenne: 15, coefficient: 2 },
        { moyenne: null, coefficient: 1 },
      ]),
    ).toBe(14);
  });

  it('ignore les coefficients invalides', () => {
    expect(
      calculerMoyenneAnnuelle([
        { moyenne: 20, coefficient: 0 },
        { moyenne: 10, coefficient: 1 },
      ]),
    ).toBe(10);
  });

  it('gère une seule période', () => {
    expect(calculerMoyenneAnnuelle([{ moyenne: 13.333, coefficient: 1 }])).toBe(13.33);
  });
});

describe('decisionFinAnnee', () => {
  it('renvoie null sans moyenne', () => {
    expect(decisionFinAnnee(null)).toBeNull();
  });

  it.each([
    [10, 'admis'],
    [16, 'admis'],
    [9.99, 'passage_conditionnel'],
    [8, 'passage_conditionnel'],
    [7.99, 'redouble'],
    [7, 'redouble'],
    [6.99, 'exclusion'],
    [0, 'exclusion'],
  ])('moyenne %s → %s', (moyenne, decision) => {
    expect(decisionFinAnnee(moyenne)).toBe(decision);
  });

  it('utilise les seuils par défaut attendus', () => {
    expect(SEUILS_DECISION_DEFAUT).toEqual({ admis: 10, passageConditionnel: 8, redouble: 7 });
  });

  it('accepte des seuils personnalisés', () => {
    expect(decisionFinAnnee(11, { admis: 12, passageConditionnel: 10, redouble: 8 })).toBe(
      'passage_conditionnel',
    );
  });
});
