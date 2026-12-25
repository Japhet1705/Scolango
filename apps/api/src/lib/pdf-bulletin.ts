/**
 * Génération des bulletins PDF côté serveur avec pdfkit.
 *
 * Les polices DejaVu (embarquees dans apps/api/assets/fonts) couvrent les
 * accents français et les caractères typographiques ; le rendu ne dépend donc
 * pas des polices installées sur la machine.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type { BulletinsClasse, EleveBulletin } from './evaluation.js';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const DOSSIER_POLICES = path.resolve(ICI, '../../assets/fonts');
const POLICE_NORMALE = path.join(DOSSIER_POLICES, 'DejaVuSans.ttf');
const POLICE_GRAS = path.join(DOSSIER_POLICES, 'DejaVuSans-Bold.ttf');

const ACCENT = '#0e5a45';
const TEXTE = '#17201b';
const MUTED = '#5f6d66';
const LIGNE = '#c6bca6';
const FOND = '#f3f1ea';
const FOND_ALTERNE = '#faf9f5';

const MARGE = 36;
const LARGEUR_PAGE = 595.28;
const HAUTEUR_PAGE = 841.89;
const LARGEUR_CONTENU = LARGEUR_PAGE - 2 * MARGE;
const DROITE = LARGEUR_PAGE - MARGE;

const LIBELLES_STATUT: Record<string, string> = {
  actif: 'Actif',
  transfere: 'Transféré',
  abandon: 'Abandon',
  exclu: 'Exclu',
  diplome: 'Diplômé',
};

function nombre(valeur: number, decimales = 2): string {
  return valeur.toFixed(decimales).replace('.', ',');
}

function dateFr(iso: string): string {
  const [annee, mois, jour] = iso.split('-');
  return annee && mois && jour ? `${jour}/${mois}/${annee}` : iso;
}

function imageDepuisDataUrl(dataUrl: string | null | undefined): Buffer | null {
  if (!dataUrl) return null;
  const correspondance = /^data:image\/(png|jpeg);base64,(.+)$/.exec(dataUrl);
  if (!correspondance) return null;
  try {
    return Buffer.from(correspondance[2]!, 'base64');
  } catch {
    return null;
  }
}

function tronquerTexte(texte: string, maxCaracteres: number): string {
  const propre = texte.replace(/\s+/g, ' ').trim();
  return propre.length <= maxCaracteres ? propre : `${propre.slice(0, maxCaracteres - 1)}…`;
}

interface Colonne {
  titre: string;
  largeur: number;
  align: 'left' | 'center';
}

const COLONNES: Colonne[] = [
  { titre: 'MATIÈRE', largeur: 150, align: 'left' },
  { titre: 'COEF', largeur: 28, align: 'center' },
  { titre: 'DEVOIRS', largeur: 42, align: 'center' },
  { titre: 'COMPOS.', largeur: 44, align: 'center' },
  { titre: 'MOYENNE', largeur: 50, align: 'center' },
  { titre: 'POINTS', largeur: 38, align: 'center' },
  { titre: 'RANG', largeur: 32, align: 'center' },
  { titre: 'APPRÉCIATION', largeur: 0, align: 'left' },
];

function dessinerBulletin(
  doc: PDFKit.PDFDocument,
  bulletin: BulletinsClasse,
  eleve: EleveBulletin,
): void {
  const { ecole, annee, periode, classe } = bulletin;
  const gauche = MARGE;

  // ── En-tête ────────────────────────────────────────────────────────────────
  const logo = imageDepuisDataUrl(ecole.logoPath);
  let xTexte = gauche;
  let largeurTexte = 320;
  if (logo) {
    try {
      doc.image(logo, gauche, MARGE - 3, { fit: [30, 30] });
      xTexte = gauche + 36;
      largeurTexte = 284;
    } catch {
      // Image illisible : le bulletin est généré sans logo.
    }
  }
  doc.font('gras').fontSize(15).fillColor(TEXTE).text(ecole.nom, xTexte, MARGE, { width: largeurTexte, lineBreak: false, height: 20, ellipsis: true });
  let yEntete = MARGE + 20;
  const coordonnees = [ecole.adresse, ecole.ville, ecole.pays].filter(Boolean).join(' · ');
  if (coordonnees) {
    doc.font('normale').fontSize(8).fillColor(MUTED).text(coordonnees, xTexte, yEntete, { width: largeurTexte, lineBreak: false, height: 11, ellipsis: true });
    yEntete += 11;
  }
  const contacts = [ecole.telephone, ecole.email].filter(Boolean).join(' · ');
  if (contacts) {
    doc.font('normale').fontSize(8).fillColor(MUTED).text(contacts, xTexte, yEntete, { width: largeurTexte, lineBreak: false, height: 11, ellipsis: true });
  }

  doc.font('gras').fontSize(13).fillColor(ACCENT).text('BULLETIN DE NOTES', gauche + 300, MARGE - 1, { width: DROITE - (gauche + 300), align: 'right', lineBreak: false });
  doc.font('normale').fontSize(8.5).fillColor(MUTED).text(`Année scolaire ${annee.libelle}`, gauche + 300, MARGE + 17, { width: DROITE - (gauche + 300), align: 'right', lineBreak: false });
  doc.font('gras').fontSize(10.5).fillColor(TEXTE).text(periode.nom, gauche + 300, MARGE + 30, { width: DROITE - (gauche + 300), align: 'right', lineBreak: false });

  let y = MARGE + 50;
  doc.moveTo(gauche, y).lineTo(DROITE, y).lineWidth(1.4).strokeColor(ACCENT).stroke();
  y += 9;

  // ── Bloc élève ─────────────────────────────────────────────────────────────
  const hauteurBloc = 54;
  doc.roundedRect(gauche, y, LARGEUR_CONTENU, hauteurBloc, 4).fillColor(FOND).fill();
  doc.font('gras').fontSize(11.5).fillColor(TEXTE).text(`${eleve.prenom} ${eleve.nom}`.toUpperCase(), gauche + 10, y + 7, { width: 255, lineBreak: false, height: 15, ellipsis: true });
  doc.font('normale').fontSize(8.5).fillColor(MUTED).text(`Matricule : ${eleve.matricule}`, gauche + 10, y + 25, { width: 255, lineBreak: false });
  doc.text(`Né(e) le : ${dateFr(eleve.dateNaissance)}  (${eleve.sexe === 'F' ? 'F' : 'M'})`, gauche + 10, y + 37, { width: 255, lineBreak: false });
  doc.font('gras').fontSize(9.5).fillColor(TEXTE).text(`Classe : ${classe.nom}`, gauche + 280, y + 7, { width: 235, lineBreak: false, height: 14, ellipsis: true });
  doc.font('normale').fontSize(8.5).fillColor(MUTED).text(`Effectif : ${eleve.effectifClasse} élèves`, gauche + 280, y + 25, { width: 235, lineBreak: false });
  doc.text(`Statut : ${LIBELLES_STATUT[eleve.statut] ?? eleve.statut}`, gauche + 280, y + 37, { width: 235, lineBreak: false });
  y += hauteurBloc + 11;

  // ── Tableau des matières ───────────────────────────────────────────────────
  const largeurAppreciation = LARGEUR_CONTENU - COLONNES.slice(0, 7).reduce((s, c) => s + c.largeur, 0);
  COLONNES[7]!.largeur = largeurAppreciation;

  doc.rect(gauche, y, LARGEUR_CONTENU, 17).fillColor(ACCENT).fill();
  let x = gauche;
  for (const colonne of COLONNES) {
    doc.font('gras').fontSize(6.8).fillColor('#ffffff').text(colonne.titre, x + 3, y + 5, { width: colonne.largeur - 6, align: colonne.align, lineBreak: false });
    x += colonne.largeur;
  }
  y += 17;

  for (const [index, matiere] of eleve.matieres.entries()) {
    const largeurNom = COLONNES[0]!.largeur - 8;
    const appreciation = matiere.appreciation ? tronquerTexte(matiere.appreciation, 120) : '';
    doc.font('gras').fontSize(7.5);
    const hauteurNom = Math.max(9, doc.heightOfString(matiere.nom, { width: largeurNom }));
    doc.font('normale').fontSize(6.7);
    const hauteurAppreciation = appreciation
      ? Math.max(9, doc.heightOfString(appreciation, { width: largeurAppreciation - 8 }))
      : 9;
    const hauteurLigne = Math.max(16.5, hauteurAppreciation + 7, hauteurNom + 6);

    if (index % 2 === 1) {
      doc.rect(gauche, y, LARGEUR_CONTENU, hauteurLigne).fillColor(FOND_ALTERNE).fill();
    }

    const yTexte = y + 4.5;
    let xc = gauche;

    doc.font('gras').fontSize(7.5).fillColor(TEXTE);
    doc.text(matiere.nom, xc + 3, yTexte + 1, { width: largeurNom });
    xc += COLONNES[0]!.largeur;

    doc.font('normale').fontSize(7.5).fillColor(TEXTE);
    doc.text(nombre(matiere.coefficient, 1), xc + 3, yTexte + 1, { width: COLONNES[1]!.largeur - 6, align: 'center', lineBreak: false });
    xc += COLONNES[1]!.largeur;

    doc.fillColor(MUTED);
    doc.text(matiere.moyenneDevoirs !== null ? nombre(matiere.moyenneDevoirs) : '—', xc + 3, yTexte + 1, { width: COLONNES[2]!.largeur - 6, align: 'center', lineBreak: false });
    xc += COLONNES[2]!.largeur;

    doc.text(matiere.moyenneCompositions !== null ? nombre(matiere.moyenneCompositions) : '—', xc + 3, yTexte + 1, { width: COLONNES[3]!.largeur - 6, align: 'center', lineBreak: false });
    xc += COLONNES[3]!.largeur;

    doc.font('gras').fillColor(TEXTE);
    doc.text(matiere.moyenne !== null ? nombre(matiere.moyenne) : '—', xc + 3, yTexte + 1, { width: COLONNES[4]!.largeur - 6, align: 'center', lineBreak: false });
    xc += COLONNES[4]!.largeur;

    doc.font('normale');
    doc.text(matiere.points !== null ? nombre(matiere.points) : '—', xc + 3, yTexte + 1, { width: COLONNES[5]!.largeur - 6, align: 'center', lineBreak: false });
    xc += COLONNES[5]!.largeur;

    doc.fillColor(MUTED);
    doc.text(matiere.rang !== null ? `${matiere.rang}e` : '—', xc + 3, yTexte + 1, { width: COLONNES[6]!.largeur - 6, align: 'center', lineBreak: false });
    xc += COLONNES[6]!.largeur;

    if (appreciation) {
      doc.font('normale').fontSize(6.7).fillColor(MUTED).text(appreciation, xc + 3, yTexte, { width: largeurAppreciation - 8 });
    }

    y += hauteurLigne;
    doc.moveTo(gauche, y).lineTo(DROITE, y).lineWidth(0.3).strokeColor(LIGNE).stroke();
  }

  // ── Totaux, moyenne générale ───────────────────────────────────────────────
  y += 8;
  doc.font('normale').fontSize(8).fillColor(MUTED).text(
    `Total coefficients : ${nombre(eleve.totalCoefficients, 1)}   ·   Total points : ${nombre(eleve.totalPoints)}`,
    gauche, y, { width: 260, lineBreak: false },
  );
  doc.text(
    `Absences : ${eleve.absences.total}${eleve.absences.total > 0 ? ` (dont ${eleve.absences.justifiees} justifiée${eleve.absences.justifiees > 1 ? 's' : ''})` : ''}   ·   Retards : ${eleve.absences.retards}`,
    gauche, y + 13, { width: 260, lineBreak: false },
  );

  doc.roundedRect(DROITE - 250, y - 4, 250, 44, 4).fillColor(ACCENT).fill();
  doc.font('gras').fontSize(12.5).fillColor('#ffffff').text(
    eleve.moyenneGenerale !== null
      ? `MOYENNE GÉNÉRALE : ${nombre(eleve.moyenneGenerale)} / 20`
      : 'MOYENNE GÉNÉRALE : —',
    DROITE - 242, y + 5, { width: 234, align: 'center', lineBreak: false },
  );
  doc.font('normale').fontSize(8).fillColor('#ffffff').text(
    eleve.moyenneGenerale !== null
      ? `Rang : ${eleve.rang ?? '—'}e / ${eleve.effectifEvalues}   ·   Mention : ${eleve.mention ?? '—'}`
      : 'Aucune note sur la période',
    DROITE - 242, y + 23, { width: 234, align: 'center', lineBreak: false },
  );
  y += 50;

  if (y > 660) {
    doc.addPage();
    y = MARGE;
  }

  // ── Appréciation générale ──────────────────────────────────────────────────
  const libelleConseil = periode.dateConseil
    ? `APPRÉCIATION GÉNÉRALE DU CONSEIL — SÉANCE DU ${dateFr(periode.dateConseil).toUpperCase()}`
    : 'APPRÉCIATION GÉNÉRALE DU CONSEIL';
  doc.font('gras').fontSize(8).fillColor(TEXTE).text(libelleConseil, gauche, y, { lineBreak: false });
  y += 12;
  const appreciationGenerale = eleve.appreciationGenerale?.trim() || '—';
  doc.font('normale').fontSize(8.5);
  const hauteurBlocAppreciation = Math.max(26, doc.heightOfString(appreciationGenerale, { width: LARGEUR_CONTENU - 20 }) + 12);
  doc.roundedRect(gauche, y, LARGEUR_CONTENU, hauteurBlocAppreciation, 3).lineWidth(0.6).strokeColor(LIGNE).stroke();
  doc.fillColor(TEXTE).text(appreciationGenerale, gauche + 10, y + 6, { width: LARGEUR_CONTENU - 20 });
  y += hauteurBlocAppreciation + 26;

  if (y > 730) {
    doc.addPage();
    y = MARGE + 20;
  }

  // ── Signatures ─────────────────────────────────────────────────────────────
  const largeurSignature = 150;
  doc.moveTo(gauche, y + 14).lineTo(gauche + largeurSignature, y + 14).lineWidth(0.5).strokeColor(LIGNE).stroke();
  doc.font('normale').fontSize(7.5).fillColor(MUTED).text('Le Professeur principal', gauche, y + 18, { width: largeurSignature, align: 'center', lineBreak: false });
  doc.moveTo(DROITE - largeurSignature, y + 14).lineTo(DROITE, y + 14).lineWidth(0.5).strokeColor(LIGNE).stroke();
  doc.text('Le Proviseur', DROITE - largeurSignature, y + 18, { width: largeurSignature, align: 'center', lineBreak: false });

  // Signature du chef d'établissement et cachet officiel (si paramétrés)
  const signature = imageDepuisDataUrl(ecole.signaturePath);
  if (signature) {
    try {
      doc.image(signature, DROITE - largeurSignature / 2 - 42, y - 26, { fit: [84, 28] });
    } catch {
      // Image illisible : ignorée.
    }
  }
  const cachet = imageDepuisDataUrl(ecole.cachetPath);
  if (cachet) {
    try {
      doc.image(cachet, DROITE - largeurSignature - 54, y - 34, { fit: [52, 52] });
    } catch {
      // Image illisible : ignorée.
    }
  }
}

function ecrirePiedsDePage(doc: PDFKit.PDFDocument, bulletin: BulletinsClasse): void {
  const plage = doc.bufferedPageRange();
  const editeLe = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
  for (let i = 0; i < plage.count; i++) {
    doc.switchToPage(plage.start + i);
    const margeBasse = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const yPied = HAUTEUR_PAGE - 24;
    doc.font('normale').fontSize(6.8).fillColor(MUTED).text(
      `Bulletin édité le ${editeLe} · Scolango · ${bulletin.ecole.nom}`,
      MARGE, yPied, { width: LARGEUR_CONTENU - 70, lineBreak: false, height: 10, ellipsis: true },
    );
    doc.text(`Page ${i + 1} / ${plage.count}`, DROITE - 70, yPied, { width: 70, align: 'right', lineBreak: false });
    doc.page.margins.bottom = margeBasse;
  }
}

function creerDocumentPdf(remplir: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: MARGE,
      bufferPages: true,
      info: { Title: 'Bulletins scolaires — Scolango', Author: 'Scolango' },
    });
    const morceaux: Buffer[] = [];
    doc.on('data', (morceau: Buffer) => morceaux.push(morceau));
    doc.on('end', () => resolve(Buffer.concat(morceaux)));
    doc.on('error', reject);
    try {
      remplir(doc);
    } catch (erreur) {
      reject(erreur);
      return;
    }
    doc.end();
  });
}

/** Génère un PDF contenant un bulletin par élève (un élève par page). */
export function genererBulletinsPdf(bulletin: BulletinsClasse, eleves: EleveBulletin[]): Promise<Buffer> {
  return creerDocumentPdf((doc) => {
    doc.registerFont('normale', POLICE_NORMALE);
    doc.registerFont('gras', POLICE_GRAS);
    eleves.forEach((eleve, index) => {
      if (index > 0) doc.addPage();
      dessinerBulletin(doc, bulletin, eleve);
    });
    ecrirePiedsDePage(doc, bulletin);
  });
}
