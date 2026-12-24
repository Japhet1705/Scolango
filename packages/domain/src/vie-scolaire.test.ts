import { describe, expect, it } from 'vitest';
import {
  compterAssiduite,
  detecterConflitsCreneaux,
  dureeMinutes,
  joursAbsenceDistincts,
  jourSemaine,
  nombreJoursOuvres,
  plagesSeChevauchent,
  tauxPresence,
  trierCreneaux,
  type CreneauHoraire,
} from './vie-scolaire.js';

describe('jourSemaine', () => {
  it('renvoie 1 pour lundi et 7 pour dimanche', () => {
    expect(jourSemaine('2024-01-01')).toBe(1);
    expect(jourSemaine('2024-01-06')).toBe(6);
    expect(jourSemaine('2024-01-07')).toBe(7);
  });
});

describe('nombreJoursOuvres', () => {
  it('compte du lundi au samedi, bornes incluses', () => {
    expect(nombreJoursOuvres('2024-01-01', '2024-01-07')).toBe(6);
    expect(nombreJoursOuvres('2024-01-06', '2024-01-07')).toBe(1);
    expect(nombreJoursOuvres('2024-01-01', '2024-01-01')).toBe(1);
  });

  it('renvoie 0 pour des bornes inversées', () => {
    expect(nombreJoursOuvres('2024-01-07', '2024-01-01')).toBe(0);
  });
});

describe('tauxPresence', () => {
  it('calcule la part des jours sans absence', () => {
    expect(tauxPresence(0, 20)).toBe(100);
    expect(tauxPresence(2, 20)).toBe(90);
    expect(tauxPresence(20, 20)).toBe(0);
  });

  it('borne entre 0 et 100 et arrondit au dixième', () => {
    expect(tauxPresence(25, 20)).toBe(0);
    expect(tauxPresence(1, 3)).toBe(66.7);
    expect(tauxPresence(2, 3)).toBe(33.3);
  });

  it('renvoie null sans jour ouvré', () => {
    expect(tauxPresence(1, 0)).toBeNull();
    expect(tauxPresence(0, -1)).toBeNull();
  });
});

describe('compterAssiduite', () => {
  it('compte absences justifiées, non justifiées et retards', () => {
    const compteur = compterAssiduite([
      { statut: 'present' },
      { statut: 'absent', justifie: true },
      { statut: 'absent', justifie: false },
      { statut: 'absent', justifie: null },
      { statut: 'retard', justifie: true },
      { statut: 'retard' },
    ]);
    expect(compteur).toEqual({
      absences: 3,
      absencesJustifiees: 1,
      absencesNonJustifiees: 2,
      retards: 2,
    });
  });

  it('renvoie des zéros pour une liste vide', () => {
    expect(compterAssiduite([])).toEqual({
      absences: 0,
      absencesJustifiees: 0,
      absencesNonJustifiees: 0,
      retards: 0,
    });
  });
});

describe('joursAbsenceDistincts', () => {
  it('compte une fois par date, même avec plusieurs absences le même jour', () => {
    expect(
      joursAbsenceDistincts([
        { statut: 'absent', date: '2026-03-10' },
        { statut: 'absent', date: '2026-03-10T00:00:00.000Z' },
        { statut: 'absent', date: '2026-03-11' },
        { statut: 'retard', date: '2026-03-12' },
        { statut: 'absent', date: null },
      ]),
    ).toBe(2);
  });
});

describe('plages horaires', () => {
  it('dureeMinutes calcule un écart en minutes', () => {
    expect(dureeMinutes('07:30', '09:30')).toBe(120);
    expect(dureeMinutes('13:00', '13:45')).toBe(45);
  });

  it('détecte le chevauchement sans compter les plages qui se touchent', () => {
    expect(plagesSeChevauchent('07:30', '09:30', '09:30', '11:30')).toBe(false);
    expect(plagesSeChevauchent('07:30', '09:30', '09:00', '10:00')).toBe(true);
    expect(plagesSeChevauchent('08:00', '10:00', '07:30', '09:30')).toBe(true);
    expect(plagesSeChevauchent('09:00', '09:30', '07:30', '11:30')).toBe(true);
  });
});

describe('detecterConflitsCreneaux', () => {
  const base: CreneauHoraire = {
    id: 'a',
    jour: 1,
    heureDebut: '07:30',
    heureFin: '09:30',
    classeId: 'c1',
    enseignantId: 'e1',
    salle: 'Salle 101',
  };

  it('signale un conflit de classe pour un même créneau horaire', () => {
    const conflits = detecterConflitsCreneaux([base], {
      jour: 1,
      heureDebut: '08:00',
      heureFin: '09:00',
      classeId: 'c1',
      enseignantId: 'e2',
      salle: 'Salle 102',
    });
    expect(conflits).toHaveLength(1);
    expect(conflits[0]).toMatchObject({ type: 'classe', creneauId: 'a' });
  });

  it('signale les conflits d’enseignant et de salle entre classes différentes', () => {
    const conflits = detecterConflitsCreneaux([base], {
      jour: 1,
      heureDebut: '07:00',
      heureFin: '08:00',
      classeId: 'c2',
      enseignantId: 'e1',
      salle: ' salle 101 ',
    });
    expect(conflits.map((c) => c.type).sort()).toEqual(['enseignant', 'salle']);
  });

  it('ignore le créneau lui-même, les autres jours et les plages disjointes', () => {
    expect(detecterConflitsCreneaux([base], { ...base, salle: 'Salle 101' })).toEqual([]);
    expect(detecterConflitsCreneaux([base], { ...base, id: null, jour: 2 })).toEqual([]);
    expect(detecterConflitsCreneaux([base], { ...base, id: null, heureDebut: '09:30', heureFin: '11:30' })).toEqual(
      [],
    );
    expect(
      detecterConflitsCreneaux([base], { ...base, id: null, heureDebut: '09:30', heureFin: '11:30' }),
    ).toEqual([]);
  });

  it('cumule plusieurs conflits pour un même créneau existant', () => {
    const conflits = detecterConflitsCreneaux([base], {
      jour: 1,
      heureDebut: '07:30',
      heureFin: '09:30',
      classeId: 'c1',
      enseignantId: 'e1',
      salle: 'Salle 101',
    });
    expect(conflits.map((c) => c.type).sort()).toEqual(['classe', 'enseignant', 'salle']);
  });

  it('ne signale pas de conflit de salle si l’une des salles est vide', () => {
    expect(
      detecterConflitsCreneaux([{ ...base, salle: null }], {
        jour: 1,
        heureDebut: '08:00',
        heureFin: '09:00',
        classeId: 'c2',
        enseignantId: 'e2',
        salle: 'Salle 101',
      }),
    ).toEqual([]);
  });
});

describe('trierCreneaux', () => {
  it('trie par jour puis heure de début sans muter la liste', () => {
    const liste = [
      { jour: 2, heureDebut: '10:00', heureFin: '11:00', id: 'b' },
      { jour: 1, heureDebut: '13:00', heureFin: '15:00', id: 'c' },
      { jour: 1, heureDebut: '07:30', heureFin: '09:30', id: 'a' },
    ];
    expect(trierCreneaux(liste).map((c) => c.id)).toEqual(['a', 'c', 'b']);
    expect(liste[0]?.id).toBe('b');
  });
});
