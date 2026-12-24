/**
 * Reçu de paiement PDF (format A5) généré côté serveur avec pdfkit.
 *
 * Les polices DejaVu embarquées dans apps/api/assets/fonts couvrent les
 * accents français ; le rendu ne dépend pas des polices de la machine.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import {
  LIBELLES_MODE_PAIEMENT,
  LIBELLES_TYPE_PAIEMENT,
  montantEnLettres,
  type ModePaiement,
  type TypePaiement,
} from '@scolango/domain';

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
const ROUGE = '#9c2a1e';
const ROUGE_FOND = '#fbe9e6';

const MARGE = 30;
const LARGEUR_PAGE = 419.53;
const HAUTEUR_PAGE = 595.28;
const LARGEUR_CONTENU = LARGEUR_PAGE - 2 * MARGE;
const DROITE = LARGEUR_PAGE - MARGE;

export interface RecuPaiement {
  ecole: {
    nom: string;
    adresse: string | null;
    ville: string | null;
    pays: string;
    telephone: string | null;
    email: string | null;
    devise: string;
  };
  annee: { libelle: string };
  eleve: { nom: string; prenom: string; matricule: string; classe: string | null };
  paiement: {
    recuNumero: string;
    datePaiement: string;
    montant: number;
    type: string;
    mode: string;
    reference: string | null;
    statut: string;
    annuleLe: string | null;
    motifAnnulation: string | null;
    echeanceLibelle: string | null;
    caissier: { prenom: string; nom: string } | null;
  };
}

function dateFr(iso: string | null): string {
  if (!iso) return '—';
  const [annee, mois, jour] = iso.split('-');
  return annee && mois && jour ? `${jour}/${mois}/${annee}` : iso;
}

function nombreFr(valeur: number): string {
  return String(Math.round(valeur)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
}

function deviseAffichee(devise: string): string {
  return devise === 'XOF' ? 'FCFA' : devise;
}

function dessinerRecu(doc: PDFKit.PDFDocument, recu: RecuPaiement): void {
  const gauche = MARGE;
  const { ecole, annee, eleve, paiement } = recu;
  const montantTexte = `${nombreFr(paiement.montant)} ${deviseAffichee(ecole.devise)}`;
  const typeLibelle = LIBELLES_TYPE_PAIEMENT[paiement.type as TypePaiement] ?? paiement.type;
  const modeLibelle = LIBELLES_MODE_PAIEMENT[paiement.mode as ModePaiement] ?? paiement.mode;

  // ── En-tête école ─────────────────────────────────────────────────────────
  doc.font('gras').fontSize(12.5).fillColor(TEXTE).text(ecole.nom, gauche, MARGE, { width: 230, lineBreak: false, height: 17, ellipsis: true });
  let yEntete = MARGE + 18;
  const coordonnees = [ecole.adresse, ecole.ville, ecole.pays].filter(Boolean).join(' · ');
  if (coordonnees) {
    doc.font('normale').fontSize(7).fillColor(MUTED).text(coordonnees, gauche, yEntete, { width: 230, lineBreak: false, height: 10, ellipsis: true });
    yEntete += 10;
  }
  const contacts = [ecole.telephone, ecole.email].filter(Boolean).join(' · ');
  if (contacts) {
    doc.font('normale').fontSize(7).fillColor(MUTED).text(contacts, gauche, yEntete, { width: 230, lineBreak: false, height: 10, ellipsis: true });
  }

  doc.font('gras').fontSize(10.5).fillColor(ACCENT).text('REÇU DE PAIEMENT', gauche + 230, MARGE - 1, { width: DROITE - (gauche + 230), align: 'right', lineBreak: false });
  doc.font('normale').fontSize(7.5).fillColor(MUTED).text(`Année scolaire ${annee.libelle}`, gauche + 230, MARGE + 15, { width: DROITE - (gauche + 230), align: 'right', lineBreak: false });

  let y = MARGE + 46;
  doc.moveTo(gauche, y).lineTo(DROITE, y).lineWidth(1.4).strokeColor(ACCENT).stroke();
  y += 12;

  // ── Bandeau d'annulation ──────────────────────────────────────────────────
  if (paiement.statut === 'annule') {
    const h = 26;
    doc.roundedRect(gauche, y, LARGEUR_CONTENU, h, 4).fillColor(ROUGE_FOND).fill();
    doc.roundedRect(gauche, y, LARGEUR_CONTENU, h, 4).lineWidth(0.8).strokeColor(ROUGE).stroke();
    const motif = paiement.motifAnnulation ? ` — ${paiement.motifAnnulation}` : '';
    doc.font('gras').fontSize(8.5).fillColor(ROUGE).text(
      `PAIEMENT ANNULÉ le ${dateFr(paiement.annuleLe)}${motif}`,
      gauche + 9, y + 8, { width: LARGEUR_CONTENU - 18, lineBreak: false, height: 12, ellipsis: true },
    );
    y += h + 10;
  }

  // ── Numéro et date ────────────────────────────────────────────────────────
  doc.font('gras').fontSize(12.5).fillColor(TEXTE).text(`Reçu n° ${paiement.recuNumero}`, gauche, y, { width: 240, lineBreak: false });
  doc.font('normale').fontSize(8.5).fillColor(MUTED).text(`Date du paiement : ${dateFr(paiement.datePaiement)}`, gauche + 200, y + 3, { width: DROITE - (gauche + 200), align: 'right', lineBreak: false });
  y += 22;

  // ── Élève ─────────────────────────────────────────────────────────────────
  const hEleve = 38;
  doc.roundedRect(gauche, y, LARGEUR_CONTENU, hEleve, 4).fillColor(FOND).fill();
  doc.font('gras').fontSize(10.5).fillColor(TEXTE).text(`${eleve.prenom} ${eleve.nom}`.toUpperCase(), gauche + 10, y + 6, { width: LARGEUR_CONTENU - 20, lineBreak: false, height: 14, ellipsis: true });
  doc.font('normale').fontSize(8).fillColor(MUTED).text(`Matricule : ${eleve.matricule}  ·  Classe : ${eleve.classe ?? '—'}`, gauche + 10, y + 23, { width: LARGEUR_CONTENU - 20, lineBreak: false, height: 11, ellipsis: true });
  y += hEleve + 14;

  // ── Détails ───────────────────────────────────────────────────────────────
  const lignes: Array<[string, string]> = [
    ['Objet du paiement', paiement.echeanceLibelle ? `${typeLibelle} — ${paiement.echeanceLibelle}` : typeLibelle],
    ['Mode de paiement', paiement.reference ? `${modeLibelle} · Réf. ${paiement.reference}` : modeLibelle],
    ['Encaissé par', paiement.caissier ? `${paiement.caissier.prenom} ${paiement.caissier.nom}` : '—'],
  ];
  for (const [libelle, valeur] of lignes) {
    doc.font('normale').fontSize(8.5).fillColor(MUTED).text(libelle, gauche, y + 4, { width: 130, lineBreak: false });
    doc.font('gras').fontSize(8.5).fillColor(TEXTE).text(valeur, gauche + 135, y + 4, { width: LARGEUR_CONTENU - 135, align: 'right', lineBreak: false, height: 12, ellipsis: true });
    y += 20;
    doc.moveTo(gauche, y).lineTo(DROITE, y).lineWidth(0.5).strokeColor(LIGNE).stroke();
    y += 2;
  }
  y += 10;

  // ── Montant réglé ─────────────────────────────────────────────────────────
  const hMontant = 44;
  doc.roundedRect(gauche, y, LARGEUR_CONTENU, hMontant, 4).fillColor(ACCENT_FOND).fill();
  doc.font('normale').fontSize(7).fillColor(MUTED).text('MONTANT RÉGLÉ', gauche + 12, y + 8, { width: 160, lineBreak: false, characterSpacing: 0.6 });
  doc.font('gras').fontSize(18).fillColor(ACCENT).text(montantTexte, gauche + 12, y + 17, { width: LARGEUR_CONTENU - 24, align: 'right', lineBreak: false });
  y += hMontant + 12;

  // ── Montant en lettres ────────────────────────────────────────────────────
  const lettresBrutes = montantEnLettres(paiement.montant, 'francs CFA');
  const lettres = lettresBrutes.charAt(0).toUpperCase() + lettresBrutes.slice(1);
  const largeurTexteLettres = LARGEUR_CONTENU - 24;
  doc.font('gras').fontSize(9);
  const hauteurLettres = doc.heightOfString(lettres, { width: largeurTexteLettres });
  const hLettres = Math.max(44, hauteurLettres + 30);
  doc.roundedRect(gauche, y, LARGEUR_CONTENU, hLettres, 4).lineWidth(0.6).strokeColor(LIGNE).stroke();
  doc.font('normale').fontSize(7.5).fillColor(MUTED).text('Arrêté le présent reçu à la somme de :', gauche + 12, y + 8, { width: largeurTexteLettres, lineBreak: false });
  doc.font('gras').fontSize(9).fillColor(TEXTE).text(lettres, gauche + 12, y + 21, { width: largeurTexteLettres });
  y += hLettres + 30;

  // ── Signatures ────────────────────────────────────────────────────────────
  const largeurCol = (LARGEUR_CONTENU - 20) / 2;
  const ySignature = Math.min(Math.max(y + 8, HAUTEUR_PAGE - 140), HAUTEUR_PAGE - 105);
  doc.moveTo(gauche, ySignature).lineTo(gauche + largeurCol, ySignature).lineWidth(0.6).strokeColor(LIGNE).stroke();
  doc.font('normale').fontSize(7.5).fillColor(MUTED).text('Le caissier', gauche, ySignature + 5, { width: largeurCol, lineBreak: false });
  doc.font('gras').fontSize(8.5).fillColor(TEXTE).text(paiement.caissier ? `${paiement.caissier.prenom} ${paiement.caissier.nom}` : '—', gauche, ySignature + 16, { width: largeurCol, lineBreak: false });
  const xDroite = gauche + largeurCol + 20;
  doc.moveTo(xDroite, ySignature).lineTo(DROITE, ySignature).lineWidth(0.6).strokeColor(LIGNE).stroke();
  doc.font('normale').fontSize(7.5).fillColor(MUTED).text('Cachet et signature de l’établissement', xDroite, ySignature + 5, { width: largeurCol, lineBreak: false });

  // ── Pied ──────────────────────────────────────────────────────────────────
  // Le pied est écrit sous la marge basse : on la neutralise pour éviter
  // que pdfkit n'ajoute une page blanche.
  doc.page.margins.bottom = 0;
  const yPied = HAUTEUR_PAGE - 24;
  doc.font('normale').fontSize(6.5).fillColor(MUTED).text(`Reçu généré par Scolango · ${ecole.nom}`, gauche, yPied, { width: LARGEUR_CONTENU - 90, lineBreak: false, height: 9, ellipsis: true });
  doc.text('Document à conserver', DROITE - 90, yPied, { width: 90, align: 'right', lineBreak: false });
}

function creerDocumentPdf(remplir: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A5',
      margin: MARGE,
      bufferPages: true,
      info: { Title: 'Reçu de paiement — Scolango', Author: 'Scolango' },
    });
    doc.registerFont('normale', POLICE_NORMALE);
    doc.registerFont('gras', POLICE_GRAS);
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

/** Génère le reçu de paiement PDF (une page A5). */
export function genererRecuPdf(recu: RecuPaiement): Promise<Buffer> {
  return creerDocumentPdf((doc) => {
    dessinerRecu(doc, recu);
  });
}
