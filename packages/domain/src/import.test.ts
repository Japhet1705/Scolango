import { describe, expect, it } from 'vitest';
import {
  analyserImportEleves,
  analyserImportNotes,
  decouperCsv,
  modeleCsvImportEleves,
  modeleCsvImportNotes,
  normaliserDate,
} from './import';

const ENTETE = 'nom;prenom;sexe;dateNaissance;classe';

describe('decouperCsv', () => {
  it('détecte le point-virgule et gère les guillemets', () => {
    const grille = decouperCsv('nom;prenom\n"Kouassi; Aya";"N’Dri ""Jo"""\n');
    expect(grille).toEqual([
      ['nom', 'prenom'],
      ['Kouassi; Aya', 'N’Dri "Jo"'],
    ]);
  });

  it('accepte la virgule, le BOM et les fins de ligne CRLF', () => {
    const grille = decouperCsv('\uFEFFnom,prenom\r\nKouassi,Aya\r\n\r\n');
    expect(grille).toEqual([
      ['nom', 'prenom'],
      ['Kouassi', 'Aya'],
    ]);
  });
});

describe('normaliserDate', () => {
  it('convertit les formats français et ISO', () => {
    expect(normaliserDate('15/03/2012')).toBe('2012-03-15');
    expect(normaliserDate('5.4.2011')).toBe('2011-04-05');
    expect(normaliserDate('2012-3-5')).toBe('2012-03-05');
    expect(normaliserDate('demain')).toBeNull();
  });
});

describe('analyserImportEleves', () => {
  it('signale les colonnes obligatoires manquantes', () => {
    const rapport = analyserImportEleves('nom;prenom\nKouassi;Aya\n');
    expect(rapport.colonnesManquantes).toEqual(['sexe', 'dateNaissance']);
  });

  it('valide une ligne complète avec tuteur et classe', () => {
    const csv = `${ENTETE};tuteurNom;tuteurPrenom;tuteurLien;tuteurTelephone\nKouassi;Aya;F;15/03/2012;6e A;Kouassi;Brigitte;Mère;0500000000\n`;
    const rapport = analyserImportEleves(csv);
    expect(rapport.total).toBe(1);
    expect(rapport.valides).toBe(1);
    const ligne = rapport.lignes[0]!;
    expect(ligne.numero).toBe(2);
    expect(ligne.donnees?.classe).toBe('6e A');
    expect(ligne.donnees?.eleve).toMatchObject({
      nom: 'Kouassi',
      prenom: 'Aya',
      sexe: 'F',
      dateNaissance: '2012-03-15',
      tuteur: { nom: 'Kouassi', prenom: 'Brigitte', lien: 'Mère', telephone: '0500000000' },
    });
  });

  it('accepte « Fille »/« Garçon » et sans classe', () => {
    const rapport = analyserImportEleves(`${ENTETE}\nKouassi;Aya;Fille;2012-03-15;\nN’Dri;Koffi;Garçon;14/02/2011;6e C\n`);
    expect(rapport.valides).toBe(2);
    expect(rapport.lignes[0]!.donnees?.eleve.sexe).toBe('F');
    expect(rapport.lignes[1]!.donnees?.eleve.sexe).toBe('M');
    expect(rapport.lignes[0]!.donnees?.classe).toBeNull();
  });

  it('rapporte les erreurs ligne par ligne sans bloquer les autres', () => {
    const csv = `${ENTETE}\n;Aya;F;15/03/2012;6e A\nKouassi;;X;32/13/2012;6e A\nKouassi;Aya;F;15/03/2099;6e A\nKouassi;Koffi;M;01/01/2010;6e A\n`;
    const rapport = analyserImportEleves(csv);
    expect(rapport.total).toBe(4);
    expect(rapport.valides).toBe(1);
    expect(rapport.invalides).toBe(3);
    expect(rapport.lignes[0]!.erreurs.join(' ')).toContain('Nom');
    expect(rapport.lignes[1]!.erreurs.join(' ')).toContain('Sexe invalide');
    expect(rapport.lignes[1]!.erreurs.join(' ')).toContain('Date de naissance inexistante');
    expect(rapport.lignes[2]!.erreurs).toContain('Date de naissance dans le futur.');
    expect(rapport.lignes[3]!.valide).toBe(true);
  });

  it('exige nom et prénom du tuteur dès qu’un champ tuteur est renseigné', () => {
    const csv = `${ENTETE};tuteurNom;tuteurPrenom\nKouassi;Aya;F;15/03/2012;6e A;Kouassi;\n`;
    const rapport = analyserImportEleves(csv);
    expect(rapport.lignes[0]!.valide).toBe(false);
    expect(rapport.lignes[0]!.erreurs.join(' ')).toContain('Prénom du tuteur');
  });

  it('ignore les colonnes inconnues et les lignes vides', () => {
    const rapport = analyserImportEleves(
      `${ENTETE};observation\nKouassi;Aya;F;15/03/2012;6e A;rien\n;;;;;\n`,
    );
    expect(rapport.colonnesIgnorees).toEqual(['observation']);
    expect(rapport.total).toBe(1);
    expect(rapport.valides).toBe(1);
  });

  it('fournit un modèle importable', () => {
    const rapport = analyserImportEleves(modeleCsvImportEleves());
    expect(rapport.colonnesManquantes).toEqual([]);
    expect(rapport.total).toBe(1);
    expect(rapport.valides).toBe(1);
  });
});

describe('analyserImportNotes', () => {
  it('analyse un CSV matricule;note avec virgule décimale', () => {
    const rapport = analyserImportNotes('matricule;note\nMAT-25-0012;12,5\nmat-25-0013;15\n');
    expect(rapport.colonnesManquantes).toEqual([]);
    expect(rapport.total).toBe(2);
    expect(rapport.valides).toBe(2);
    expect(rapport.lignes[0]).toMatchObject({ matricule: 'MAT-25-0012', valeur: 12.5 });
    expect(rapport.lignes[1]).toMatchObject({ matricule: 'MAT-25-0013', valeur: 15 });
  });

  it('accepte une note vide (ignorée) et signale les erreurs', () => {
    const rapport = analyserImportNotes(
      'matricule;note\nMAT-25-0001;\nMAT-25-0002;25\nMAT-25-0003;abc\n;10\nMAT-25-0004;0\n',
    );
    expect(rapport.total).toBe(5);
    expect(rapport.valides).toBe(2);
    expect(rapport.lignes[0]).toMatchObject({ valeur: null, erreurs: [] });
    expect(rapport.lignes[1]?.erreurs.join(' ')).toContain('hors barème');
    expect(rapport.lignes[2]?.erreurs.join(' ')).toContain('illisible');
    expect(rapport.lignes[3]?.erreurs.join(' ')).toContain('Matricule manquant');
    expect(rapport.lignes[4]).toMatchObject({ valeur: 0, erreurs: [] });
  });

  it('signale les colonnes manquantes', () => {
    expect(analyserImportNotes('matricule\nMAT-25-0001\n').colonnesManquantes).toEqual(['note']);
    expect(analyserImportNotes('note\n12\n').colonnesManquantes).toEqual(['matricule']);
  });

  it('fournit un modèle pré-rempli avec les matricules', () => {
    const csv = modeleCsvImportNotes(['MAT-25-0001', 'MAT-25-0002']);
    expect(csv.split('\n')).toEqual(['matricule;note', 'MAT-25-0001;', 'MAT-25-0002;', '']);
    const rapport = analyserImportNotes(csv);
    expect(rapport.valides).toBe(2);
    expect(rapport.lignes.every((l) => l.valeur === null)).toBe(true);
  });
});
