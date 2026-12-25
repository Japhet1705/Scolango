/**
 * Listes de moyennes imprimables (PDF A4 paysage) — P6.5, lot 2 (L2.2) :
 * - liste des moyennes d'une classe par période (moyenne + rang, moyenne annuelle) ;
 * - moyennes par matière pour une période donnée.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const DOSSIER_POLICES = path.resolve(ICI, '../../assets/fonts');
const POLICE_NORMALE = path.join(DOSSIER_POLICES, 'DejaVuSans.ttf');
const POLICE_GRAS = path.join(DOSSIER_POLICES, 'DejaVuSans-Bold.ttf');

const ACCENT = '#0e5a45';
const ACCENT_FOND = '#e7f1ec';
const TEXTE = '#17201b';
const MUTED = '#5f6d66';
const LIGNE = '#c6bca6';
const FOND = '#f3f1ea';

const MARGE = 28;
const LARGEUR_PAGE = 841.89;
const HAUTEUR_PAGE = 595.28;
const DROITE = LARGEUR_PAGE - MARGE;
const LARGEUR_CONTENU = DROITE - MARGE;

interface ColonneTable {
  titre: string;
  largeur: number;
  align?: 'left' | 'center' | 'right';
}

interface LigneTable {
  cellules: string[];
  gras?: boolean;
  fondAccent?: boolean;
}

export interface ListeMoyennesParClasse {
  ecoleNom: string;
  anneeLibelle: string;
  classeNom: string;
  effectif: number;
  periodes: Array<{ id: string; nom: string }>;
  eleves: Array<{
    id: string;
    nom: string;
    prenom: string;
    matricule: string;
    periodes: Array<{ periodeId: string; moyenne: number | null; rang: number | null }>;
    moyenneAnnuelle: number | null;
    mention: string | null;
  }>;
}

export interface ListeMoyennesMatieres {
  ecoleNom: string;
  anneeLibelle: string;
  classeNom: string;
  periodeNom: string;
  matieres: Array<{ code: string; nom: string; coefficient: number }>;
  eleves: Array<{
    nom: string;
    prenom: string;
    matricule: string;
    moyennes: Array<number | null>;
    moyenneGenerale: number | null;
    rang: number | null;
  }>;
}

const note = (valeur: number | null): string =>
  valeur === null ? '—' : valeur.toFixed(2).replace('.', ',');

function dateFr(date: Date): string {
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function creerDocument(remplir: (doc: PDFKit.PDFDocument, nombreDePages: () => number) => void): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: MARGE,
      bufferPages: true,
      info: { Title: 'Liste des moyennes — Scolango', Author: 'Scolango' },
    });
    const morceaux: Buffer[] = [];
    doc.on('data', (morceau: Buffer) => morceaux.push(morceau));
    doc.on('end', () => resolve(Buffer.concat(morceaux)));
    doc.on('error', reject);
    try {
      remplir(doc, () => doc.bufferedPageRange().count);
      doc.end();
    } catch (erreur) {
      reject(erreur);
    }
  });
}

function dessinerEntete(
  doc: PDFKit.PDFDocument,
  entete: { ecoleNom: string; titre: string; sousTitre: string },
): number {
  doc.font('gras').fontSize(13).fillColor(TEXTE).text(entete.ecoleNom, MARGE, MARGE, { width: 420, lineBreak: false, height: 16, ellipsis: true });
  doc.font('gras').fontSize(11).fillColor(ACCENT).text(entete.titre, MARGE, MARGE - 1, { width: LARGEUR_CONTENU, align: 'right', lineBreak: false });
  doc.font('normale').fontSize(8).fillColor(MUTED).text(entete.sousTitre, MARGE, MARGE + 15, { width: LARGEUR_CONTENU, lineBreak: false, height: 11, ellipsis: true });
  const y = MARGE + 28;
  doc.moveTo(MARGE, y).lineTo(DROITE, y).lineWidth(1.2).strokeColor(ACCENT).stroke();
  return y + 8;
}

function dessinerTableau(
  doc: PDFKit.PDFDocument,
  colonnes: ColonneTable[],
  lignes: LigneTable[],
  yDepart: number,
): number {
  let y = yDepart;

  const entete = () => {
    doc.rect(MARGE, y, LARGEUR_CONTENU, 16).fillColor(ACCENT).fill();
    let x = MARGE;
    for (const colonne of colonnes) {
      doc.font('gras').fontSize(6.6).fillColor('#ffffff').text(colonne.titre, x + 3, y + 5, {
        width: colonne.largeur - 6,
        align: colonne.align ?? 'left',
        lineBreak: false,
        height: 9,
        ellipsis: true,
      });
      x += colonne.largeur;
    }
    y += 16;
  };

  entete();
  for (const [index, ligne] of lignes.entries()) {
    const hauteur = 14.5;
    if (y + hauteur > HAUTEUR_PAGE - 26) {
      doc.addPage();
      y = MARGE;
      entete();
    }
    if (ligne.fondAccent) {
      doc.rect(MARGE, y, LARGEUR_CONTENU, hauteur).fillColor(ACCENT_FOND).fill();
    } else if (index % 2 === 1) {
      doc.rect(MARGE, y, LARGEUR_CONTENU, hauteur).fillColor(FOND).fill();
    }
    let x = MARGE;
    for (const [i, colonne] of colonnes.entries()) {
      doc.font(ligne.gras ? 'gras' : 'normale').fontSize(7.4).fillColor(TEXTE).text(ligne.cellules[i] ?? '', x + 3, y + 4, {
        width: colonne.largeur - 6,
        align: colonne.align ?? 'left',
        lineBreak: false,
        height: 9,
        ellipsis: true,
      });
      x += colonne.largeur;
    }
    doc.moveTo(MARGE, y + hauteur).lineTo(DROITE, y + hauteur).lineWidth(0.4).strokeColor(LIGNE).stroke();
    y += hauteur;
  }
  return y;
}

function ecrirePieds(doc: PDFKit.PDFDocument, ecoleNom: string): void {
  const plage = doc.bufferedPageRange();
  const editeLe = dateFr(new Date());
  for (let i = 0; i < plage.count; i += 1) {
    doc.switchToPage(plage.start + i);
    const margeBasse = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const yPied = HAUTEUR_PAGE - 18;
    doc.font('normale').fontSize(6.8).fillColor(MUTED).text(
      `Liste éditée le ${editeLe} · Scolango · ${ecoleNom}`,
      MARGE, yPied, { width: LARGEUR_CONTENU - 70, lineBreak: false, height: 10, ellipsis: true },
    );
    doc.text(`Page ${i + 1} / ${plage.count}`, DROITE - 70, yPied, { width: 70, align: 'right', lineBreak: false });
    doc.page.margins.bottom = margeBasse;
  }
}

function equiperPolices(doc: PDFKit.PDFDocument): void {
  doc.registerFont('normale', POLICE_NORMALE);
  doc.registerFont('gras', POLICE_GRAS);
}

/** Liste des moyennes d'une classe : une colonne (moyenne + rang) par période. */
export function genererListeMoyennesClassePdf(donnees: ListeMoyennesParClasse): Promise<Buffer> {
  return creerDocument((doc) => {
    equiperPolices(doc);
    let y = dessinerEntete(doc, {
      ecoleNom: donnees.ecoleNom,
      titre: 'LISTE DES MOYENNES PAR PÉRIODE',
      sousTitre: `Année scolaire ${donnees.anneeLibelle} · Classe ${donnees.classeNom} · Effectif ${donnees.effectif}`,
    });

    const nbPeriodes = donnees.periodes.length;
    const fixes = 24 + 66 + 58 + 64;
    const largeurNomBase = 168;
    const largeurRang = 30;
    const dispo = LARGEUR_CONTENU - fixes - largeurNomBase;
    const largeurMoy = Math.min(70, Math.max(34, Math.floor((dispo - largeurRang * nbPeriodes) / Math.max(1, nbPeriodes))));
    const reste = Math.max(0, dispo - (largeurMoy + largeurRang) * nbPeriodes);

    const colonnes: ColonneTable[] = [
      { titre: 'N°', largeur: 24, align: 'center' },
      { titre: 'NOM ET PRÉNOMS', largeur: largeurNomBase + reste },
      { titre: 'MATRICULE', largeur: 66 },
      ...donnees.periodes.flatMap((periode) => [
        { titre: `${periode.nom} — Moy.`, largeur: largeurMoy, align: 'center' as const },
        { titre: 'Rang', largeur: largeurRang, align: 'center' as const },
      ]),
      { titre: 'MOY. ANNUELLE', largeur: 58, align: 'center' as const },
      { titre: 'MENTION', largeur: 64, align: 'center' as const },
    ];

    const lignes: LigneTable[] = donnees.eleves.map((eleve, index) => ({
      cellules: [
        String(index + 1),
        `${eleve.nom.toUpperCase()} ${eleve.prenom}`,
        eleve.matricule,
        ...eleve.periodes.flatMap((p) => [note(p.moyenne), p.rang !== null ? String(p.rang) : '—']),
        note(eleve.moyenneAnnuelle),
        eleve.mention ?? '—',
      ],
    }));

    y = dessinerTableau(doc, colonnes, lignes, y);
    ecrirePieds(doc, donnees.ecoleNom);
    void y;
  });
}

/** Moyennes par matière pour une classe et une période données. */
export function genererMoyennesMatieresPdf(donnees: ListeMoyennesMatieres): Promise<Buffer> {
  return creerDocument((doc) => {
    equiperPolices(doc);
    let y = dessinerEntete(doc, {
      ecoleNom: donnees.ecoleNom,
      titre: 'MOYENNES PAR MATIÈRE',
      sousTitre: `Année scolaire ${donnees.anneeLibelle} · Classe ${donnees.classeNom} · ${donnees.periodeNom}`,
    });

    const nbMatieres = donnees.matieres.length;
    const fixes = 24 + 60 + 58 + 32;
    const largeurNomBase = 176;
    const dispo = LARGEUR_CONTENU - fixes - largeurNomBase;
    const largeurMatiere = Math.min(52, Math.max(26, Math.floor(dispo / Math.max(1, nbMatieres))));
    const reste = Math.max(0, dispo - largeurMatiere * nbMatieres);

    const colonnes: ColonneTable[] = [
      { titre: 'N°', largeur: 24, align: 'center' },
      { titre: 'NOM ET PRÉNOMS', largeur: largeurNomBase + reste },
      { titre: 'MATRICULE', largeur: 60 },
      ...donnees.matieres.map((matiere) => ({
        titre: matiere.code,
        largeur: largeurMatiere,
        align: 'center' as const,
      })),
      { titre: 'MOY. GÉN.', largeur: 58, align: 'center' as const },
      { titre: 'RANG', largeur: 32, align: 'center' as const },
    ];

    const lignes: LigneTable[] = donnees.eleves.map((eleve, index) => ({
      cellules: [
        String(index + 1),
        `${eleve.nom.toUpperCase()} ${eleve.prenom}`,
        eleve.matricule,
        ...eleve.moyennes.map((m) => note(m)),
        note(eleve.moyenneGenerale),
        eleve.rang !== null ? String(eleve.rang) : '—',
      ],
    }));

    y = dessinerTableau(doc, colonnes, lignes, y);

    // Légende des matières (code → intitulé et coefficient)
    y += 10;
    if (y > HAUTEUR_PAGE - 40) {
      doc.addPage();
      y = MARGE;
    }
    const legende = donnees.matieres
      .map((matiere) => `${matiere.code} = ${matiere.nom} (coef. ${matiere.coefficient})`)
      .join('   ·   ');
    doc.font('normale').fontSize(6.8).fillColor(MUTED).text(legende, MARGE, y, {
      width: LARGEUR_CONTENU,
      lineBreak: true,
    });

    ecrirePieds(doc, donnees.ecoleNom);
  });
}
