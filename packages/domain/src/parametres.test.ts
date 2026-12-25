import { describe, expect, it } from 'vitest';
import {
  calculerMoyenneMatiere,
  decisionFinAnnee,
  formatMatricule,
  formatRecu,
  lireParametres,
  mention,
  nombreJoursOuvres,
  PARAMETRES_DEFAUT,
  parametresEcoleSchema,
  seuilsMentions,
} from './index.js';

describe('paramètres de l’établissement', () => {
  it('complète les valeurs absentes avec les défauts', () => {
    expect(lireParametres(null)).toEqual(PARAMETRES_DEFAUT);
    expect(lireParametres(undefined)).toEqual(PARAMETRES_DEFAUT);
    const partiels = lireParametres({ mentions: { tb: 17 }, prefixes: { recu: 'quit' } });
    expect(partiels.mentions).toEqual({ tb: 17, b: 14, ab: 12, passable: 10 });
    expect(partiels.prefixes).toEqual({ matricule: 'MAT', recu: 'QUIT' });
    expect(partiels.joursClasse).toEqual([1, 2, 3, 4, 5, 6]);
    expect(partiels.notation).toEqual({ poidsDevoirs: 1, poidsCompositions: 2 });
  });

  it('ignore un stockage invalide au profit des défauts', () => {
    expect(lireParametres({ mentions: { tb: 10, b: 14, ab: 12, passable: 10 } })).toEqual(PARAMETRES_DEFAUT);
    expect(lireParametres({ feries: ['2026-13-40'] })).toEqual(PARAMETRES_DEFAUT);
    expect(lireParametres({ joursClasse: [1, 1] })).toEqual(PARAMETRES_DEFAUT);
    expect(lireParametres('pas un objet')).toEqual(PARAMETRES_DEFAUT);
  });

  it('valide strictement les écritures et normalise', () => {
    const base = { ...PARAMETRES_DEFAUT };
    expect(parametresEcoleSchema.safeParse(base).success).toBe(true);
    expect(parametresEcoleSchema.safeParse({ ...base, mentions: { tb: 14, b: 16, ab: 12, passable: 10 } }).success).toBe(false);
    expect(parametresEcoleSchema.safeParse({ ...base, mentions: { tb: 12, b: 14, ab: 12, passable: 10 } }).success).toBe(false);
    expect(parametresEcoleSchema.safeParse({ ...base, decisions: { admis: 8, passageConditionnel: 10, redouble: 7 } }).success).toBe(false);
    expect(parametresEcoleSchema.safeParse({ ...base, joursClasse: [1, 1] }).success).toBe(false);
    expect(parametresEcoleSchema.safeParse({ ...base, joursClasse: [0] }).success).toBe(false);
    expect(parametresEcoleSchema.safeParse({ ...base, joursClasse: [] }).success).toBe(false);
    expect(parametresEcoleSchema.safeParse({ ...base, feries: ['2026-01-01', '2026-01-01'] }).success).toBe(false);
    expect(parametresEcoleSchema.safeParse({ ...base, prefixes: { matricule: 'MAT-1', recu: 'REC' } }).success).toBe(false);
    expect(parametresEcoleSchema.safeParse({ ...base, notation: { poidsDevoirs: 0, poidsCompositions: 2 } }).success).toBe(false);

    const normalise = parametresEcoleSchema.parse({
      ...base,
      joursClasse: [6, 4, 1],
      feries: ['2026-05-01', '2026-01-01'],
      prefixes: { matricule: 'elv', recu: 'quit' },
    });
    expect(normalise.joursClasse).toEqual([1, 4, 6]);
    expect(normalise.feries).toEqual(['2026-01-01', '2026-05-01']);
    expect(normalise.prefixes).toEqual({ matricule: 'ELV', recu: 'QUIT' });
  });

  it('barème de mentions personnalisé', () => {
    const parametres = { ...PARAMETRES_DEFAUT, mentions: { tb: 18, b: 15, ab: 12, passable: 11 } };
    const seuils = seuilsMentions(parametres);
    expect(mention(18, seuils)).toBe('Très Bien');
    expect(mention(17.99, seuils)).toBe('Bien');
    expect(mention(15, seuils)).toBe('Bien');
    expect(mention(12, seuils)).toBe('Assez Bien');
    expect(mention(11, seuils)).toBe('Passable');
    expect(mention(10.9, seuils)).toBe('Insuffisant');
    expect(mention(16)).toBe('Très Bien');
  });

  it('décisions de fin d’année personnalisées', () => {
    const seuils = { admis: 12, passageConditionnel: 9, redouble: 6 };
    expect(decisionFinAnnee(12, seuils)).toBe('admis');
    expect(decisionFinAnnee(11.99, seuils)).toBe('passage_conditionnel');
    expect(decisionFinAnnee(9, seuils)).toBe('passage_conditionnel');
    expect(decisionFinAnnee(6.5, seuils)).toBe('redouble');
    expect(decisionFinAnnee(5.99, seuils)).toBe('exclusion');
    expect(decisionFinAnnee(null, seuils)).toBeNull();
  });

  it('préfixes de numérotation', () => {
    expect(formatMatricule(2026, 1, 'ELV')).toBe('ELV-26-0001');
    expect(formatRecu(2026, 7, 'quit')).toBe('QUIT-2026-00007');
    expect(formatMatricule(2026, 1, '')).toBe('MAT-26-0001');
    expect(formatRecu(2026, 1, '   ')).toBe('REC-2026-00001');
  });

  it('jours de classe et jours fériés', () => {
    // Du lundi 5 au dimanche 11 janvier 2026 : 6 jours (lun → sam) par défaut
    expect(nombreJoursOuvres('2026-01-05', '2026-01-11')).toBe(6);
    // Semaine de 5 jours (lun → ven)
    expect(nombreJoursOuvres('2026-01-05', '2026-01-11', [1, 2, 3, 4, 5])).toBe(5);
    // Un férié le jeudi 8 janvier retiré
    expect(nombreJoursOuvres('2026-01-05', '2026-01-11', [1, 2, 3, 4, 5, 6], ['2026-01-08'])).toBe(5);
    // Férié un dimanche : aucun effet
    expect(nombreJoursOuvres('2026-01-05', '2026-01-11', [1, 2, 3, 4, 5, 6], ['2026-01-11'])).toBe(6);
    // Deux fériés
    expect(nombreJoursOuvres('2026-01-05', '2026-01-09', [1, 2, 3, 4, 5], ['2026-01-06', '2026-01-08'])).toBe(3);
  });

  it('formule de moyenne pondérée paramétrable', () => {
    const notes = [
      { type: 'devoir' as const, valeur: 12 },
      { type: 'composition' as const, valeur: 15 },
    ];
    // Défaut : (12 + 2 × 15) / 3 = 14
    expect(calculerMoyenneMatiere(notes)?.moyenne).toBe(14);
    // Poids égaux : (12 + 15) / 2 = 13,5
    expect(calculerMoyenneMatiere(notes, { poidsDevoirs: 1, poidsCompositions: 1 })?.moyenne).toBe(13.5);
    // Poids 2 / 1 : (2 × 12 + 15) / 3 = 13
    expect(calculerMoyenneMatiere(notes, { poidsDevoirs: 2, poidsCompositions: 1 })?.moyenne).toBe(13);
    // Poids invalide (0) : retour au défaut
    expect(calculerMoyenneMatiere(notes, { poidsDevoirs: 0, poidsCompositions: 2 })?.moyenne).toBe(14);
    // Compositions seules : inchangé quel que soit le poids
    expect(calculerMoyenneMatiere([{ type: 'composition', valeur: 9 }], { poidsDevoirs: 3, poidsCompositions: 1 })?.moyenne).toBe(9);
    // Devoirs seuls : inchangé
    expect(calculerMoyenneMatiere([{ type: 'interro1', valeur: 11 }], { poidsDevoirs: 3, poidsCompositions: 1 })?.moyenne).toBe(11);
  });
});
