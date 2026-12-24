/**
 * Import d'élèves depuis un fichier CSV (compatible Excel / LibreOffice).
 *
 * Le fichier attend une ligne d'en-tête ; le séparateur (`;`, `,` ou tabulation)
 * est détecté automatiquement. Chaque ligne est validée avec le même schéma que
 * la saisie manuelle (`creerEleveSchema`) et reçoit un rapport d'erreurs lisible.
 */
import { creerEleveSchema, type CreerEleveInput } from './schemas.js';

export const COLONNES_IMPORT_ELEVES = [
  'nom',
  'prenom',
  'sexe',
  'dateNaissance',
  'lieuNaissance',
  'telephone',
  'adresse',
  'tuteurNom',
  'tuteurPrenom',
  'tuteurLien',
  'tuteurTelephone',
  'tuteurEmail',
  'classe',
] as const;

export type ColonneImportEleve = (typeof COLONNES_IMPORT_ELEVES)[number];

export const COLONNES_IMPORT_OBLIGATOIRES: readonly ColonneImportEleve[] = [
  'nom',
  'prenom',
  'sexe',
  'dateNaissance',
];

const ALIAS_COLONNES: Record<string, ColonneImportEleve> = {
  nom: 'nom',
  prenom: 'prenom',
  prenoms: 'prenom',
  sexe: 'sexe',
  genre: 'sexe',
  datenaissance: 'dateNaissance',
  naissance: 'dateNaissance',
  lieunaissance: 'lieuNaissance',
  lieudenaissance: 'lieuNaissance',
  telephone: 'telephone',
  tel: 'telephone',
  adresse: 'adresse',
  classe: 'classe',
  tuteurnom: 'tuteurNom',
  nomtuteur: 'tuteurNom',
  nomdututeur: 'tuteurNom',
  tuteurprenom: 'tuteurPrenom',
  prenomtuteur: 'tuteurPrenom',
  prenomdututeur: 'tuteurPrenom',
  tuteurlien: 'tuteurLien',
  lien: 'tuteurLien',
  lienparente: 'tuteurLien',
  tuteurtel: 'tuteurTelephone',
  tuteurtelephone: 'tuteurTelephone',
  teltuteur: 'tuteurTelephone',
  tuteuremail: 'tuteurEmail',
  emailtuteur: 'tuteurEmail',
};

const LIBELLES_CHAMPS: Record<string, string> = {
  nom: 'Nom',
  prenom: 'Prénom',
  sexe: 'Sexe',
  dateNaissance: 'Date de naissance',
  lieuNaissance: 'Lieu de naissance',
  telephone: 'Téléphone',
  adresse: 'Adresse',
  'tuteur.nom': 'Nom du tuteur',
  'tuteur.prenom': 'Prénom du tuteur',
  'tuteur.lien': 'Lien du tuteur',
  'tuteur.telephone': 'Téléphone du tuteur',
  'tuteur.email': 'E-mail du tuteur',
};

function sansAccents(valeur: string): string {
  return valeur.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normaliserEntete(valeur: string): string {
  return sansAccents(valeur)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function choisirDelimiteur(ligne: string): string {
  const compte: Record<string, number> = { ';': 0, ',': 0, '\t': 0 };
  let entreGuillemets = false;
  for (const caractere of ligne) {
    if (caractere === '"') entreGuillemets = !entreGuillemets;
    else if (!entreGuillemets && caractere in compte) compte[caractere] = (compte[caractere] ?? 0) + 1;
  }
  const meilleur = Object.entries(compte).sort((a, b) => b[1] - a[1])[0];
  return meilleur && meilleur[1] > 0 ? meilleur[0] : ';';
}

/** Découpe un texte CSV en grille de cellules (guillemets doublés gérés). */
export function decouperCsv(texte: string, delimiteur?: string): string[][] {
  const contenu = texte.replace(/^\uFEFF/, '');
  const premiereLigne = contenu.split(/\r?\n/, 1)[0] ?? '';
  const sep = delimiteur ?? choisirDelimiteur(premiereLigne);

  const lignes: string[][] = [];
  let ligne: string[] = [];
  let cellule = '';
  let entreGuillemets = false;

  for (let i = 0; i < contenu.length; i++) {
    const caractere = contenu[i]!;
    if (entreGuillemets) {
      if (caractere === '"') {
        if (contenu[i + 1] === '"') {
          cellule += '"';
          i++;
        } else {
          entreGuillemets = false;
        }
      } else {
        cellule += caractere;
      }
    } else if (caractere === '"' && cellule === '') {
      entreGuillemets = true;
    } else if (caractere === sep) {
      ligne.push(cellule);
      cellule = '';
    } else if (caractere === '\n') {
      ligne.push(cellule);
      cellule = '';
      lignes.push(ligne);
      ligne = [];
    } else if (caractere !== '\r') {
      cellule += caractere;
    }
  }
  if (cellule !== '' || ligne.length > 0) {
    ligne.push(cellule);
    lignes.push(ligne);
  }
  return lignes.filter((l) => l.some((c) => c.trim() !== ''));
}

function normaliserSexe(valeur: string): 'M' | 'F' | null {
  const v = sansAccents(valeur).trim().toLowerCase();
  if (['m', 'masculin', 'garcon', 'h', 'homme'].includes(v)) return 'M';
  if (['f', 'feminin', 'fille', 'femme'].includes(v)) return 'F';
  return null;
}

/** Accepte AAAA-MM-JJ, AAAA/MM/JJ, JJ/MM/AAAA, JJ-MM-AAAA, JJ.MM.AAAA. */
export function normaliserDate(valeur: string): string | null {
  const v = valeur.trim();
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(v);
  if (iso) return `${iso[1]}-${iso[2]!.padStart(2, '0')}-${iso[3]!.padStart(2, '0')}`;
  const fr = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(v);
  if (fr) return `${fr[3]}-${fr[2]!.padStart(2, '0')}-${fr[1]!.padStart(2, '0')}`;
  return null;
}

function estDateExistante(iso: string): boolean {
  const [annee, mois, jour] = iso.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(annee, mois - 1, jour));
  return (
    date.getUTCFullYear() === annee && date.getUTCMonth() === mois - 1 && date.getUTCDate() === jour
  );
}

export interface LigneImportEleve {
  /** Numéro de ligne dans le fichier (l'en-tête est la ligne 1). */
  numero: number;
  brut: Record<string, string>;
  valide: boolean;
  erreurs: string[];
  /** Données normalisées, présentes seulement si la ligne est valide. */
  donnees?: {
    eleve: Omit<CreerEleveInput, 'inscription'>;
    /** Nom de classe demandé dans la colonne `classe` (sinon classe par défaut). */
    classe: string | null;
  };
}

export interface RapportImportEleves {
  colonnesManquantes: string[];
  colonnesIgnorees: string[];
  lignes: LigneImportEleve[];
  total: number;
  valides: number;
  invalides: number;
}

export function analyserImportEleves(texte: string): RapportImportEleves {
  const grille = decouperCsv(texte);
  if (grille.length === 0) {
    return {
      colonnesManquantes: [...COLONNES_IMPORT_OBLIGATOIRES],
      colonnesIgnorees: [],
      lignes: [],
      total: 0,
      valides: 0,
      invalides: 0,
    };
  }

  const entetes = grille[0]!;
  const positions = new Map<ColonneImportEleve, number>();
  const colonnesIgnorees: string[] = [];
  entetes.forEach((brute, index) => {
    const cle = normaliserEntete(brute);
    if (!cle) return;
    const canonique = ALIAS_COLONNES[cle];
    if (canonique && !positions.has(canonique)) positions.set(canonique, index);
    else if (!canonique) colonnesIgnorees.push(brute.trim());
  });

  const colonnesManquantes = COLONNES_IMPORT_OBLIGATOIRES.filter((c) => !positions.has(c));
  const aujourdHui = new Date().toISOString().slice(0, 10);
  const lignes: LigneImportEleve[] = [];

  for (let i = 1; i < grille.length; i++) {
    const cellules = grille[i]!;
    const brut: Record<string, string> = {};
    for (const [colonne, index] of positions) brut[colonne] = (cellules[index] ?? '').trim();

    const erreurs: string[] = [];

    const sexe = normaliserSexe(brut.sexe ?? '');
    if (!sexe) erreurs.push('Sexe invalide (attendu : M ou F, ou Fille / Garçon).');

    let dateNaissance: string | null = null;
    const dateBrute = brut.dateNaissance ?? '';
    if (!dateBrute) {
      erreurs.push('Date de naissance manquante.');
    } else {
      dateNaissance = normaliserDate(dateBrute);
      if (!dateNaissance) {
        erreurs.push(`Date de naissance illisible « ${dateBrute} » (attendu AAAA-MM-JJ ou JJ/MM/AAAA).`);
      } else if (!estDateExistante(dateNaissance)) {
        erreurs.push(`Date de naissance inexistante « ${dateBrute} ».`);
      } else if (dateNaissance > aujourdHui) {
        erreurs.push('Date de naissance dans le futur.');
      }
    }

    const tuteurRenseigne = Boolean(
      brut.tuteurNom || brut.tuteurPrenom || brut.tuteurTelephone || brut.tuteurEmail,
    );

    const candidat = {
      nom: brut.nom ?? '',
      prenom: brut.prenom ?? '',
      sexe: sexe ?? 'M',
      dateNaissance: dateNaissance ?? '2000-01-01',
      ...(brut.lieuNaissance ? { lieuNaissance: brut.lieuNaissance } : {}),
      ...(brut.telephone ? { telephone: brut.telephone } : {}),
      ...(brut.adresse ? { adresse: brut.adresse } : {}),
      ...(tuteurRenseigne
        ? {
            tuteur: {
              nom: brut.tuteurNom ?? '',
              prenom: brut.tuteurPrenom ?? '',
              lien: brut.tuteurLien || 'Tuteur',
              ...(brut.tuteurTelephone ? { telephone: brut.tuteurTelephone } : {}),
              ...(brut.tuteurEmail ? { email: brut.tuteurEmail.toLowerCase() } : {}),
            },
          }
        : {}),
      inscription: { classeId: 'import', anneeScolaireId: 'import' },
    };

    const resultat = creerEleveSchema.safeParse(candidat);
    if (!resultat.success) {
      for (const probleme of resultat.error.issues) {
        const champ = probleme.path.join('.');
        if (champ === 'sexe' || champ === 'dateNaissance') continue; // déjà signalés plus haut
        const libelle = LIBELLES_CHAMPS[champ] ?? champ;
        erreurs.push(`${libelle} : ${probleme.message}`);
      }
    }

    if (erreurs.length === 0 && resultat.success) {
      const d = resultat.data;
      const eleve: Omit<CreerEleveInput, 'inscription'> = {
        nom: d.nom,
        prenom: d.prenom,
        sexe: d.sexe,
        dateNaissance: d.dateNaissance,
        ...(d.lieuNaissance ? { lieuNaissance: d.lieuNaissance } : {}),
        ...(d.telephone ? { telephone: d.telephone } : {}),
        ...(d.adresse ? { adresse: d.adresse } : {}),
        ...(d.tuteur ? { tuteur: d.tuteur } : {}),
      };
      lignes.push({
        numero: i + 1,
        brut,
        valide: true,
        erreurs: [],
        donnees: { eleve, classe: brut.classe || null },
      });
    } else {
      lignes.push({ numero: i + 1, brut, valide: false, erreurs });
    }
  }

  const valides = lignes.filter((l) => l.valide).length;
  return {
    colonnesManquantes,
    colonnesIgnorees,
    lignes,
    total: lignes.length,
    valides,
    invalides: lignes.length - valides,
  };
}

/** Modèle de fichier à télécharger depuis l'écran d'import. */
export function modeleCsvImportEleves(): string {
  const entetes = [...COLONNES_IMPORT_ELEVES].join(';');
  const exemple = [
    'Kouassi',
    'Aya',
    'F',
    '15/03/2012',
    'Abidjan',
    '0700000000',
    'Cocody',
    'Kouassi',
    'Brigitte',
    'Mère',
    '0500000000',
    'parent@exemple.ci',
    '6e A',
  ].join(';');
  return `${entetes}\n${exemple}\n`;
}

// ─── Import de notes (matricule ; note) ─────────────────────────────────────

export const COLONNES_IMPORT_NOTES = ['matricule', 'note'] as const;

export interface LigneImportNote {
  /** Numéro de ligne dans le fichier (l'en-tête est la ligne 1). */
  numero: number;
  matricule: string;
  /** Note sur 20, ou `null` si la cellule est vide (note ignorée). */
  valeur: number | null;
  erreurs: string[];
}

export interface RapportImportNotes {
  colonnesManquantes: string[];
  lignes: LigneImportNote[];
  total: number;
  valides: number;
  invalides: number;
}

const ALIAS_MATRICULE = ['matricule', 'mat', 'matricules', 'id'];
const ALIAS_NOTE = ['note', 'notes', 'valeur', 'note20', 'note/20'];

/**
 * Analyse un CSV `matricule;note` (un élève par ligne). Une cellule de note vide
 * est valide et signifie « ne pas toucher à la note existante ».
 */
export function analyserImportNotes(texte: string): RapportImportNotes {
  const grille = decouperCsv(texte);
  if (grille.length === 0) {
    return {
      colonnesManquantes: [...COLONNES_IMPORT_NOTES],
      lignes: [],
      total: 0,
      valides: 0,
      invalides: 0,
    };
  }

  const entetes = grille[0]!;
  const positionMatricule = entetes.findIndex((e) => ALIAS_MATRICULE.includes(normaliserEntete(e)));
  const positionNote = entetes.findIndex((e) => ALIAS_NOTE.includes(normaliserEntete(e)));
  const colonnesManquantes: string[] = [];
  if (positionMatricule < 0) colonnesManquantes.push('matricule');
  if (positionNote < 0) colonnesManquantes.push('note');

  const lignes: LigneImportNote[] = [];
  for (let i = 1; i < grille.length; i++) {
    const cellules = grille[i]!;
    const matricule = (positionMatricule >= 0 ? (cellules[positionMatricule] ?? '') : '').trim().toUpperCase();
    const bruteNote = (positionNote >= 0 ? (cellules[positionNote] ?? '') : '').trim().replace(',', '.');
    const erreurs: string[] = [];

    if (!matricule) erreurs.push('Matricule manquant.');
    let valeur: number | null = null;
    if (bruteNote !== '') {
      const nombre = Number(bruteNote);
      if (!Number.isFinite(nombre)) erreurs.push(`Note illisible « ${bruteNote} ».`);
      else if (nombre < 0 || nombre > 20) erreurs.push('Note hors barème (0 à 20).');
      else valeur = Math.round(nombre * 100) / 100;
    }
    lignes.push({ numero: i + 1, matricule, valeur, erreurs });
  }

  const valides = lignes.filter((l) => l.erreurs.length === 0).length;
  return {
    colonnesManquantes,
    lignes,
    total: lignes.length,
    valides,
    invalides: lignes.length - valides,
  };
}

/** Modèle d'import de notes pré-rempli avec les matricules de la classe. */
export function modeleCsvImportNotes(matricules: readonly string[]): string {
  return ['matricule;note', ...matricules.map((m) => `${m};`)].join('\n') + '\n';
}
