/**
 * Seed de démonstration Scolango v2.
 *
 * Crée un établissement ivoirien réaliste : 1 année scolaire, 4 classes,
 * 9 matières, 8 enseignants, 32 élèves, tuteurs, inscriptions, frais et
 * échéances, paiements, notes des 2 premiers trimestres, quelques absences,
 * un emploi du temps et un journal d'audit.
 *
 * Idempotent : le script vide toutes les tables puis les recrée.
 * Refusé en production sauf si DEMO_MODE=true.
 *
 *   npm run db:seed -w @scolango/db
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { Algorithm, hash } from '@node-rs/argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

const here = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(here, '../../../.env') });

const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'Scolango!2026';

if (process.env.NODE_ENV === 'production' && process.env.DEMO_MODE !== 'true') {
  throw new Error('Seed refusé en production (DEMO_MODE différent de true).');
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL manquant.');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

// ─── Utilitaires déterministes ──────────────────────────────────────────────

function d(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampNote(v: number): number {
  return Math.max(0, Math.min(20, Math.round(v * 10) / 10));
}

function pad(n: number, len: number): string {
  return String(n).padStart(len, '0');
}

let matriculeSeq = 0;
function matricule(anneeDebut: number): string {
  matriculeSeq += 1;
  return `MAT-${String(anneeDebut % 100).padStart(2, '0')}-${pad(matriculeSeq, 4)}`;
}

// ─── Données de référence ───────────────────────────────────────────────────

const CLASSES = [
  {
    nom: '6e A',
    niveau: '6e',
    serie: null as string | null,
    capacite: 45,
    frais: { inscription: 30_000, scolarite: 240_000 },
    tranches: [80_000, 80_000, 80_000],
    profEmail: 'prof.maths@le-phare.ci',
    matieres: [
      ['FRA', 5],
      ['MAT', 4],
      ['ANG', 3],
      ['HGE', 2],
      ['SVT', 2],
      ['PCT', 2],
      ['ESP', 2],
      ['EPS', 1],
    ] as const,
  },
  {
    nom: '5e B',
    niveau: '5e',
    serie: null,
    capacite: 45,
    frais: { inscription: 30_000, scolarite: 240_000 },
    tranches: [80_000, 80_000, 80_000],
    profEmail: 'prof.francais@le-phare.ci',
    matieres: [
      ['FRA', 5],
      ['MAT', 4],
      ['ANG', 3],
      ['HGE', 2],
      ['SVT', 2],
      ['PCT', 2],
      ['ESP', 2],
      ['EPS', 1],
    ] as const,
  },
  {
    nom: '2nde C',
    niveau: '2nde',
    serie: 'C',
    capacite: 40,
    frais: { inscription: 40_000, scolarite: 300_000 },
    tranches: [100_000, 100_000, 100_000],
    profEmail: 'prof.pct@le-phare.ci',
    matieres: [
      ['MAT', 5],
      ['PCT', 4],
      ['SVT', 3],
      ['FRA', 3],
      ['ANG', 2],
      ['HGE', 2],
      ['ESP', 2],
      ['EPS', 1],
    ] as const,
  },
  {
    nom: 'Tle D',
    niveau: 'Terminale',
    serie: 'D',
    capacite: 36,
    frais: { inscription: 45_000, scolarite: 340_000 },
    tranches: [120_000, 110_000, 110_000],
    profEmail: 'prof.svt@le-phare.ci',
    matieres: [
      ['MAT', 5],
      ['PCT', 4],
      ['SVT', 3],
      ['FRA', 3],
      ['ANG', 2],
      ['HGE', 2],
      ['PHI', 2],
      ['ESP', 2],
      ['EPS', 1],
    ] as const,
  },
];

const MATIERES = [
  { code: 'FRA', nom: 'Français', groupe: 'Lettres' },
  { code: 'MAT', nom: 'Mathématiques', groupe: 'Sciences' },
  { code: 'ANG', nom: 'Anglais', groupe: 'Langues' },
  { code: 'HGE', nom: "Histoire-Géographie", groupe: 'Sciences humaines' },
  { code: 'SVT', nom: 'Sciences de la Vie et de la Terre', groupe: 'Sciences' },
  { code: 'PCT', nom: 'Physique-Chimie-Technologie', groupe: 'Sciences' },
  { code: 'EPS', nom: 'Éducation Physique et Sportive', groupe: 'Sport' },
  { code: 'ESP', nom: 'Espagnol', groupe: 'Langues' },
  { code: 'PHI', nom: 'Philosophie', groupe: 'Lettres' },
];

const ENSEIGNANTS = [
  { email: 'prof.maths@le-phare.ci', nom: 'Kouassi', prenom: 'Jean-Baptiste', specialite: 'Mathématiques', matiere: 'MAT' },
  { email: 'prof.francais@le-phare.ci', nom: 'Diallo', prenom: 'Mariam', specialite: 'Français', matiere: 'FRA' },
  { email: 'prof.anglais@le-phare.ci', nom: 'Traoré', prenom: 'Sarah', specialite: 'Anglais', matiere: 'ANG' },
  { email: 'prof.hg@le-phare.ci', nom: "N'Guessan", prenom: 'Paul', specialite: 'Histoire-Géographie', matiere: 'HGE' },
  { email: 'prof.svt@le-phare.ci', nom: 'Koffi', prenom: 'Solange', specialite: 'Sciences de la Vie et de la Terre', matiere: 'SVT' },
  { email: 'prof.pct@le-phare.ci', nom: 'Yéo', prenom: 'Souleymane', specialite: 'Physique-Chimie', matiere: 'PCT' },
  { email: 'prof.eps@le-phare.ci', nom: 'Zadi', prenom: 'Dimitri', specialite: 'Éducation Physique et Sportive', matiere: 'EPS' },
  { email: 'prof.philo@le-phare.ci', nom: 'Aka', prenom: 'Chantal', specialite: 'Philosophie / Espagnol', matiere: 'PHI' },
];

const STAFF = [
  { email: 'superadmin@le-phare.ci', nom: 'Scolango', prenom: 'Super Admin', role: 'superadmin' as const },
  { email: 'admin@le-phare.ci', nom: 'Ouattara', prenom: 'Serge', role: 'admin' as const },
  { email: 'directeur@le-phare.ci', nom: 'Bamba', prenom: 'Aminata', role: 'directeur' as const },
  { email: 'censeur@le-phare.ci', nom: 'Kouamé', prenom: 'Ismaël', role: 'censeur' as const },
  { email: 'surveillant@le-phare.ci', nom: 'Diomandé', prenom: 'Awa', role: 'surveillant' as const },
  { email: 'secretaire@le-phare.ci', nom: 'Konan', prenom: 'Estelle', role: 'secretaire' as const },
  { email: 'comptable@le-phare.ci', nom: 'Yao', prenom: 'Patrick', role: 'comptable' as const },
];

/** 32 élèves : 8 par classe, dans l'ordre des classes. */
const ELEVES: Array<[string, string, 'M' | 'F', string, string]> = [
  ['Kouadio', 'Aya', 'F', '2013-03-12', 'Yamoussoukro'],
  ['Traoré', 'Moussa', 'M', '2013-07-04', 'Bouaké'],
  ["N'Guessan", 'Grâce', 'F', '2013-01-25', 'Abidjan'],
  ['Diabaté', 'Souleymane', 'M', '2013-11-08', 'Korhogo'],
  ['Bamba', 'Nafissatou', 'F', '2013-05-19', 'Abidjan'],
  ['Yao', 'Jean-Marc', 'M', '2013-09-30', 'Daloa'],
  ['Coulibaly', 'Awa', 'F', '2013-02-14', 'San-Pédro'],
  ['Ouattara', 'Ibrahim', 'M', '2013-12-02', 'Abidjan'],
  ['Koné', 'Fatoumata', 'F', '2012-04-22', 'Odienné'],
  ['Kouamé', 'Serge', 'M', '2012-08-15', 'Abidjan'],
  ['Soro', 'Mariam', 'F', '2012-06-11', 'Bouaké'],
  ['Gnahoré', 'Wilfried', 'M', '2012-10-03', 'Abidjan'],
  ['Kobenan', 'Estelle', 'F', '2012-01-09', 'Man'],
  ['Touré', 'Idrissa', 'M', '2012-03-27', 'Boundiali'],
  ['Assi', 'Rebecca', 'F', '2012-12-18', 'Abidjan'],
  ['Zadi', 'Pacôme', 'M', '2012-05-06', 'Gagnoa'],
  ['Diallo', 'Aïcha', 'F', '2010-02-20', 'Abidjan'],
  ['Koffi', 'Ange', 'M', '2010-06-14', 'Abidjan'],
  ['Bamba', 'Salimata', 'F', '2010-09-05', 'Bouaké'],
  ['Yao', 'Christ-Emmanuel', 'M', '2010-04-11', 'Abidjan'],
  ['Cissé', 'Mahamadou', 'M', '2010-11-29', 'Korhogo'],
  ['Aka', 'Pélagie', 'F', '2010-07-23', 'Abidjan'],
  ['Dembélé', 'Oumar', 'M', '2010-01-17', 'Séguéla'],
  ['Kouassi', 'Prisca', 'F', '2010-10-08', 'Abidjan'],
  ["N'Dri", 'Armand', 'M', '2009-03-03', 'Abidjan'],
  ['Ouattara', 'Hadja', 'F', '2009-08-21', 'Abidjan'],
  ['Kouadio', 'Georges', 'M', '2009-05-12', 'Daloa'],
  ['Sanogo', 'Aminata', 'F', '2009-12-01', 'Bouaké'],
  ['Gbato', 'Yannick', 'M', '2009-02-06', 'Abidjan'],
  ['Diomandé', 'Mariame', 'F', '2009-09-19', 'Abidjan'],
  ['Kouakou', 'Franck', 'M', '2009-06-25', 'Abidjan'],
  ['Traoré', 'Kadidja', 'F', '2009-11-11', 'Abidjan'],
];

const PRENOMS_PERE = ['Emmanuel', 'Vincent', 'Adama', 'Fabrice', 'Serge', 'Pascal', 'Hervé', 'Dramane'];
const PRENOMS_MERE = ['Brigitte', 'Solange', 'Mariam', 'Céline', 'Awa', 'Fatou', 'Joséphine', 'Denise'];
const PROFESSIONS = ['Commerçant', 'Enseignante', 'Infirmier', 'Fonctionnaire', 'Couturière', 'Chauffeur', 'Agente de santé', 'Technicien'];
const MODES: Array<'Wave' | 'OrangeMoney' | 'MTN' | 'Especes' | 'Cheque'> = ['Wave', 'OrangeMoney', 'MTN', 'Especes', 'Cheque'];

// ─── Seed ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log('→ Nettoyage des tables…');
  const suppressions = [
    prisma.refreshToken,
    prisma.journalAudit,
    prisma.pieceJointe,
    prisma.sequence,
    prisma.paiement,
    prisma.remise,
    prisma.echeance,
    prisma.fraisScolaire,
    prisma.evenementDiscipline,
    prisma.presence,
    prisma.creneau,
    prisma.note,
    prisma.periode,
    prisma.inscription,
    prisma.eleveTuteur,
    prisma.tuteur,
    prisma.eleve,
    prisma.classeMatiere,
    prisma.classe,
    prisma.matiere,
    prisma.serie,
    prisma.niveau,
    prisma.cycle,
    prisma.anneeScolaire,
    prisma.utilisateur,
    prisma.ecole,
  ];
  for (const table of suppressions) {
    await (table as { deleteMany: () => Promise<unknown> }).deleteMany();
  }

  console.log('→ Établissement, année, référentiel…');
  const ecole = await prisma.ecole.create({
    data: {
      nom: 'Lycée Moderne Le Phare',
      slug: 'le-phare',
      adresse: 'Riviera 2, Cocody',
      ville: 'Abidjan',
      pays: "Côte d'Ivoire",
      devise: 'XOF',
      telephone: '+225 27 22 45 67 89',
      email: 'contact@le-phare.ci',
    },
  });

  const annee = await prisma.anneeScolaire.create({
    data: {
      ecoleId: ecole.id,
      libelle: '2025-2026',
      dateDebut: d('2025-09-15'),
      dateFin: d('2026-06-30'),
      active: true,
    },
  });

  const cycleCollege = await prisma.cycle.create({
    data: {
      ecoleId: ecole.id,
      code: 'college',
      libelle: 'Collège',
      ministere: "Ministère de l'Éducation Nationale",
      dren: 'DREN Abidjan 2',
      iep: 'IEP Cocody 1',
    },
  });
  const cycleLycee = await prisma.cycle.create({
    data: {
      ecoleId: ecole.id,
      code: 'lycee',
      libelle: 'Lycée',
      ministere: "Ministère de l'Éducation Nationale",
      dren: 'DREN Abidjan 2',
      iep: 'IEP Cocody 1',
    },
  });

  const niveauxData: Array<[string, string, number]> = [
    ['college', '6e', 1],
    ['college', '5e', 2],
    ['college', '4e', 3],
    ['college', '3e', 4],
    ['lycee', '2nde', 5],
    ['lycee', '1ère', 6],
    ['lycee', 'Terminale', 7],
  ];
  const niveaux = new Map<string, { id: string }>();
  for (const [cycleCode, libelle, ordre] of niveauxData) {
    const cycle = cycleCode === 'college' ? cycleCollege : cycleLycee;
    const niveau = await prisma.niveau.create({
      data: { ecoleId: ecole.id, cycleId: cycle.id, libelle, ordre },
    });
    niveaux.set(libelle, niveau);
  }

  const serie2ndeC = await prisma.serie.create({
    data: {
      ecoleId: ecole.id,
      niveauId: niveaux.get('2nde')!.id,
      code: 'C',
      libelle: 'Série C — Mathématiques et sciences physiques',
    },
  });
  const serieTleD = await prisma.serie.create({
    data: {
      ecoleId: ecole.id,
      niveauId: niveaux.get('Terminale')!.id,
      code: 'D',
      libelle: 'Série D — Mathématiques et sciences de la nature',
    },
  });
  await prisma.serie.create({
    data: { ecoleId: ecole.id, niveauId: niveaux.get('1ère')!.id, code: 'C', libelle: 'Série C' },
  });
  await prisma.serie.create({
    data: { ecoleId: ecole.id, niveauId: niveaux.get('1ère')!.id, code: 'D', libelle: 'Série D' },
  });

  // ─── Comptes ──────────────────────────────────────────────────────────────

  console.log('→ Comptes utilisateurs…');
  const motDePasseHash = await hash(DEMO_PASSWORD, {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  const utilisateurs: Record<string, { id: string; email: string; nom: string; prenom: string }> = {};
  for (const membre of STAFF) {
    const u = await prisma.utilisateur.create({
      data: {
        ecoleId: ecole.id,
        email: membre.email,
        passwordHash: motDePasseHash,
        nom: membre.nom,
        prenom: membre.prenom,
        role: membre.role,
      },
    });
    utilisateurs[membre.email] = u;
  }

  const enseignantsParMatiere = new Map<string, string>();
  for (const ens of ENSEIGNANTS) {
    const u = await prisma.utilisateur.create({
      data: {
        ecoleId: ecole.id,
        email: ens.email,
        passwordHash: motDePasseHash,
        nom: ens.nom,
        prenom: ens.prenom,
        role: 'enseignant',
        specialite: ens.specialite,
      },
    });
    utilisateurs[ens.email] = u;
    enseignantsParMatiere.set(ens.matiere, u.id);
    if (ens.matiere === 'PHI') enseignantsParMatiere.set('ESP', u.id);
  }

  // ─── Matières ─────────────────────────────────────────────────────────────

  const matieres: Record<string, { id: string }> = {};
  for (const m of MATIERES) {
    matieres[m.code] = await prisma.matiere.create({
      data: { ecoleId: ecole.id, nom: m.nom, code: m.code, groupe: m.groupe },
    });
  }

  // ─── Classes, matières de classe, frais et échéances ──────────────────────

  console.log('→ Classes, matières, frais…');
  const classes: Array<{
    id: string;
    nom: string;
    classeMatieres: Array<{ id: string; matiereCode: string; enseignantId: string | null }>;
    fraisId: string;
    echeances: Array<{ id: string; montant: number; dateLimite: Date; ordre: number }>;
  }> = [];

  for (const [index, c] of CLASSES.entries()) {
    const niveau = niveaux.get(c.niveau)!;
    const serie = c.serie === 'C' ? serie2ndeC : c.serie === 'D' ? serieTleD : null;
    const classe = await prisma.classe.create({
      data: {
        ecoleId: ecole.id,
        anneeScolaireId: annee.id,
        niveauId: niveau.id,
        serieId: serie ? serie.id : null,
        nom: c.nom,
        capacite: c.capacite,
        profPrincipalId: utilisateurs[c.profEmail]!.id,
      },
    });

    const classeMatieres: Array<{ id: string; matiereCode: string; enseignantId: string | null }> = [];
    for (const [ordre, couple] of c.matieres.entries()) {
      const [code, coef] = couple;
      const enseignantId = enseignantsParMatiere.get(code) ?? null;
      const cm = await prisma.classeMatiere.create({
        data: {
          ecoleId: ecole.id,
          classeId: classe.id,
          matiereId: matieres[code]!.id,
          enseignantId,
          coefficient: coef,
          ordre,
        },
      });
      classeMatieres.push({ id: cm.id, matiereCode: code, enseignantId });
    }

    const frais = await prisma.fraisScolaire.create({
      data: {
        ecoleId: ecole.id,
        classeId: classe.id,
        anneeScolaireId: annee.id,
        montantInscription: c.frais.inscription,
        montantScolarite: c.frais.scolarite,
      },
    });

    const datesEcheances = ['2025-10-15', '2026-01-15', '2026-04-15'];
    const echeances: Array<{ id: string; montant: number; dateLimite: Date; ordre: number }> = [];
    for (const [i, montant] of c.tranches.entries()) {
      const e = await prisma.echeance.create({
        data: {
          ecoleId: ecole.id,
          fraisScolaireId: frais.id,
          libelle: `${i + 1}${i === 0 ? 're' : 'e'} tranche`,
          montant,
          dateLimite: d(datesEcheances[i]!),
          ordre: i + 1,
        },
      });
      echeances.push({ id: e.id, montant, dateLimite: e.dateLimite, ordre: e.ordre });
    }

    classes.push({ id: classe.id, nom: c.nom, classeMatieres, fraisId: frais.id, echeances });
    void index;
  }

  // ─── Élèves, tuteurs, inscriptions, paiements, remises ────────────────────

  console.log('→ Élèves, tuteurs, inscriptions, paiements…');
  const eleves: Array<{ id: string; nom: string; prenom: string; classeIndex: number; matricule: string }> = [];
  const tuteurs: Array<{ id: string; nom: string; prenom: string; eleveId: string }> = [];

  let recuSeq2025 = 0;
  let recuSeq2026 = 0;

  for (const [i, eleveData] of ELEVES.entries()) {
    const [nom, prenom, sexe, dateNaissance, lieuNaissance] = eleveData;
    const classeIndex = Math.floor(i / 8);
    const classe = classes[classeIndex]!;
    const mat = matricule(2025);
    const eleve = await prisma.eleve.create({
      data: {
        ecoleId: ecole.id,
        matricule: mat,
        nom,
        prenom,
        sexe,
        dateNaissance: d(dateNaissance),
        lieuNaissance,
        adresse: `${['Cocody', 'Riviera', 'Angré', 'Yopougon', 'Marcory', 'Treichville', 'Plateau', 'Adjamé'][i % 8]}, Abidjan`,
        telephone: `+225 07 ${pad(10 + (i % 80), 2)} ${pad((i * 13) % 100, 2)} ${pad((i * 29) % 100, 2)} ${pad((i * 41) % 100, 2)}`,
      },
    });
    eleves.push({ id: eleve.id, nom, prenom, classeIndex, matricule: mat });

    await prisma.inscription.create({
      data: {
        ecoleId: ecole.id,
        eleveId: eleve.id,
        anneeScolaireId: annee.id,
        classeId: classe.id,
        statut: 'actif',
        dateEntree: d('2025-09-15'),
      },
    });

    // Tuteur : père dans 2 cas sur 3, mère sinon.
    const estMere = i % 3 === 0;
    const prenomTuteur = estMere
      ? PRENOMS_MERE[i % PRENOMS_MERE.length]!
      : PRENOMS_PERE[i % PRENOMS_PERE.length]!;
    const tuteur = await prisma.tuteur.create({
      data: {
        ecoleId: ecole.id,
        nom,
        prenom: prenomTuteur,
        lien: estMere ? 'Mère' : 'Père',
        telephone: `+225 05 ${pad(20 + (i % 70), 2)} ${pad((i * 17) % 100, 2)} ${pad((i * 31) % 100, 2)} ${pad((i * 43) % 100, 2)}`,
        profession: PROFESSIONS[i % PROFESSIONS.length],
      },
    });
    tuteurs.push({ id: tuteur.id, nom, prenom: prenomTuteur, eleveId: eleve.id });

    await prisma.eleveTuteur.create({
      data: { eleveId: eleve.id, tuteurId: tuteur.id, prioritaire: true },
    });

    // Remises : bourse de 20 % pour l'élève 3, remise de 50 000 pour l'élève 26.
    if (i === 2) {
      await prisma.remise.create({
        data: {
          ecoleId: ecole.id,
          eleveId: eleve.id,
          anneeScolaireId: annee.id,
          type: 'pourcentage',
          valeur: 20,
          motif: "Bourse d'excellence",
          autoriseParId: utilisateurs['directeur@le-phare.ci']!.id,
        },
      });
    }
    if (i === 25) {
      await prisma.remise.create({
        data: {
          ecoleId: ecole.id,
          eleveId: eleve.id,
          anneeScolaireId: annee.id,
          type: 'montant',
          valeur: 50_000,
          motif: 'Réduction fratrie',
          autoriseParId: utilisateurs['directeur@le-phare.ci']!.id,
        },
      });
    }

    // Paiements : inscription (sauf 1 élève sur 8) + 0 à 3 tranches.
    const comptable = utilisateurs['comptable@le-phare.ci']!;
    const nbTranches = [3, 2, 1, 0, 3, 1, 2, 0, 3, 2][i % 10]!;

    if (i % 8 !== 5) {
      const anneePaiement = 2025;
      const seq = anneePaiement === 2025 ? ++recuSeq2025 : ++recuSeq2026;
      await prisma.paiement.create({
        data: {
          ecoleId: ecole.id,
          eleveId: eleve.id,
          anneeScolaireId: annee.id,
          montant: CLASSES[classeIndex]!.frais.inscription,
          type: 'inscription',
          datePaiement: d(`2025-09-${pad(16 + (i % 10), 2)}`),
          mode: MODES[i % MODES.length]!,
          reference: MODES[i % MODES.length] === 'Especes' ? null : `TX-${2025}-${pad(1000 + i * 7, 5)}`,
          recuNumero: `REC-2025-${pad(seq, 5)}`,
          caissierId: comptable.id,
        },
      });
    }

    for (let t = 0; t < nbTranches; t++) {
      const echeance = classe.echeances[t]!;
      const jourPaiement = new Date(echeance.dateLimite.getTime() - (5 - (i % 3)) * 86_400_000);
      const anneePaiement = jourPaiement.getUTCFullYear();
      const seq = anneePaiement === 2025 ? ++recuSeq2025 : ++recuSeq2026;
      await prisma.paiement.create({
        data: {
          ecoleId: ecole.id,
          eleveId: eleve.id,
          anneeScolaireId: annee.id,
          montant: echeance.montant,
          type: 'scolarite',
          datePaiement: jourPaiement,
          mode: MODES[(i + t) % MODES.length]!,
          reference:
            MODES[(i + t) % MODES.length] === 'Especes'
              ? null
              : `TX-${anneePaiement}-${pad(2000 + i * 11 + t, 5)}`,
          recuNumero: `REC-${anneePaiement}-${pad(seq, 5)}`,
          caissierId: comptable.id,
          echeanceId: echeance.id,
        },
      });
    }
  }

  // Comptes parent / élève reliés aux profils.
  const parent1 = await prisma.utilisateur.create({
    data: {
      ecoleId: ecole.id,
      email: 'parent1@le-phare.ci',
      passwordHash: motDePasseHash,
      nom: tuteurs[0]!.nom,
      prenom: tuteurs[0]!.prenom,
      role: 'parent',
    },
  });
  await prisma.tuteur.update({ where: { id: tuteurs[0]!.id }, data: { utilisateurId: parent1.id } });

  const parent2 = await prisma.utilisateur.create({
    data: {
      ecoleId: ecole.id,
      email: 'parent2@le-phare.ci',
      passwordHash: motDePasseHash,
      nom: tuteurs[16]!.nom,
      prenom: tuteurs[16]!.prenom,
      role: 'parent',
    },
  });
  await prisma.tuteur.update({ where: { id: tuteurs[16]!.id }, data: { utilisateurId: parent2.id } });

  const eleveUser = await prisma.utilisateur.create({
    data: {
      ecoleId: ecole.id,
      email: 'eleve1@le-phare.ci',
      passwordHash: motDePasseHash,
      nom: eleves[0]!.nom,
      prenom: eleves[0]!.prenom,
      role: 'eleve',
    },
  });
  await prisma.eleve.update({ where: { id: eleves[0]!.id }, data: { utilisateurId: eleveUser.id } });

  // ─── Périodes et notes ────────────────────────────────────────────────────

  console.log('→ Périodes, notes…');
  const periode1 = await prisma.periode.create({
    data: {
      ecoleId: ecole.id,
      anneeScolaireId: annee.id,
      nom: '1er trimestre',
      type: 'trimestre',
      ordre: 1,
      dateDebut: d('2025-10-01'),
      dateFin: d('2025-12-19'),
      dateLimiteSaisie: d('2025-12-19'),
      verrouillee: true,
      coefficient: 1,
    },
  });
  const periode2 = await prisma.periode.create({
    data: {
      ecoleId: ecole.id,
      anneeScolaireId: annee.id,
      nom: '2e trimestre',
      type: 'trimestre',
      ordre: 2,
      dateDebut: d('2026-01-05'),
      dateFin: d('2026-03-27'),
      dateLimiteSaisie: d('2026-03-27'),
      verrouillee: false,
      coefficient: 1,
    },
  });
  await prisma.periode.create({
    data: {
      ecoleId: ecole.id,
      anneeScolaireId: annee.id,
      nom: '3e trimestre',
      type: 'trimestre',
      ordre: 3,
      dateDebut: d('2026-04-06'),
      dateFin: d('2026-06-26'),
      dateLimiteSaisie: d('2026-06-26'),
      verrouillee: false,
      coefficient: 1,
    },
  });

  const notesBatch: Array<{
    ecoleId: string;
    eleveId: string;
    classeMatiereId: string;
    periodeId: string;
    type: 'interro1' | 'interro2' | 'devoir' | 'composition';
    valeur: number;
    dateEvaluation: Date;
    saisieParId: string | null;
  }> = [];

  const datesP1: Record<string, string> = {
    interro1: '2025-10-14',
    interro2: '2025-11-05',
    devoir: '2025-11-24',
    composition: '2025-12-10',
  };
  const datesP2: Record<string, string> = {
    interro1: '2026-01-20',
    devoir: '2026-02-10',
  };

  for (const [i, eleve] of eleves.entries()) {
    const classe = classes[eleve.classeIndex]!;
    const niveauxEleve = 9.2 + ((i * 37) % 700) / 100; // 9.2 → 16.2

    for (const [cmIndex, cm] of classe.classeMatieres.entries()) {
      const rnd = mulberry32(i * 1000 + cmIndex * 53 + 7);
      const affinite = (rnd() - 0.5) * 3;

      const ajouter = (
        periodeId: string,
        type: 'interro1' | 'interro2' | 'devoir' | 'composition',
        date: string,
      ) => {
        const base = niveauxEleve + affinite + (rnd() - 0.5) * 4;
        notesBatch.push({
          ecoleId: ecole.id,
          eleveId: eleve.id,
          classeMatiereId: cm.id,
          periodeId,
          type,
          valeur: clampNote(base),
          dateEvaluation: d(date),
          saisieParId: cm.enseignantId,
        });
      };

      for (const type of ['interro1', 'interro2', 'devoir', 'composition'] as const) {
        ajouter(periode1.id, type, datesP1[type]!);
      }
      for (const type of ['interro1', 'devoir'] as const) {
        ajouter(periode2.id, type, datesP2[type]!);
      }
    }
  }

  for (let i = 0; i < notesBatch.length; i += 500) {
    await prisma.note.createMany({ data: notesBatch.slice(i, i + 500) });
  }

  // ─── Présences ────────────────────────────────────────────────────────────

  console.log('→ Présences, discipline, emploi du temps…');
  const joursEcole = [
    '2025-12-08',
    '2025-12-09',
    '2025-12-10',
    '2025-12-11',
    '2025-12-12',
    '2025-12-15',
    '2025-12-16',
    '2025-12-17',
    '2025-12-18',
    '2025-12-19',
  ];
  const surveillant = utilisateurs['surveillant@le-phare.ci']!;
  const presencesBatch: Array<{
    ecoleId: string;
    eleveId: string;
    date: Date;
    statut: 'absent' | 'retard';
    motif: string | null;
    justifie: boolean;
    saisiParId: string;
  }> = [];
  const motifsAbsence = ['Maladie', 'Raison familiale', 'Non justifié', 'Rendez-vous médical'];

  for (const [i, eleve] of eleves.entries()) {
    const rnd = mulberry32(4242 + i * 97);
    for (const jour of joursEcole) {
      const tirage = rnd();
      if (tirage < 0.045) {
        presencesBatch.push({
          ecoleId: ecole.id,
          eleveId: eleve.id,
          date: d(jour),
          statut: 'absent',
          motif: motifsAbsence[Math.floor(rnd() * motifsAbsence.length)]!,
          justifie: rnd() < 0.6,
          saisiParId: surveillant.id,
        });
      } else if (tirage < 0.075) {
        presencesBatch.push({
          ecoleId: ecole.id,
          eleveId: eleve.id,
          date: d(jour),
          statut: 'retard',
          motif: 'Transport',
          justifie: false,
          saisiParId: surveillant.id,
        });
      }
    }
  }
  if (presencesBatch.length > 0) await prisma.presence.createMany({ data: presencesBatch });

  const censeur = utilisateurs['censeur@le-phare.ci']!;
  await prisma.evenementDiscipline.createMany({
    data: [
      {
        ecoleId: ecole.id,
        eleveId: eleves[9]!.id,
        date: d('2025-11-18'),
        type: 'avertissement',
        motif: 'Bavardage répété en cours de mathématiques',
        saisiParId: censeur.id,
      },
      {
        ecoleId: ecole.id,
        eleveId: eleves[18]!.id,
        date: d('2025-12-02'),
        type: 'blame',
        motif: 'Retards répétés et insolence envers un surveillant',
        saisiParId: censeur.id,
      },
      {
        ecoleId: ecole.id,
        eleveId: eleves[23]!.id,
        date: d('2025-12-16'),
        type: 'exclusion',
        motif: 'Usage du téléphone pendant une évaluation',
        sanction: 'Exclusion temporaire',
        dureeJours: 1,
        saisiParId: censeur.id,
      },
    ],
  });

  // Emploi du temps : 4 créneaux par jour, du lundi au vendredi, sans conflit enseignant.
  const creneauxHoraires = [
    ['07:30', '09:30'],
    ['09:45', '11:45'],
    ['13:00', '15:00'],
    ['15:15', '17:15'],
  ] as const;
  const occupationsEnseignant = new Set<string>();
  const creneauxBatch: Array<{
    ecoleId: string;
    classeId: string;
    matiereId: string;
    enseignantId: string | null;
    jour: number;
    heureDebut: string;
    heureFin: string;
    salle: string;
  }> = [];

  for (const [classeIndex, classe] of classes.entries()) {
    const cmList = classe.classeMatieres;
    for (let jour = 1; jour <= 5; jour++) {
      for (const [slotIndex, [heureDebut, heureFin]] of creneauxHoraires.entries()) {
        const cm = cmList[(slotIndex + jour + classeIndex * 2) % cmList.length]!;
        const cle = `${cm.enseignantId}|${jour}|${heureDebut}`;
        if (cm.enseignantId && occupationsEnseignant.has(cle)) continue;
        if (cm.enseignantId) occupationsEnseignant.add(cle);
        creneauxBatch.push({
          ecoleId: ecole.id,
          classeId: classe.id,
          matiereId: matieres[cm.matiereCode]!.id,
          enseignantId: cm.enseignantId,
          jour,
          heureDebut,
          heureFin,
          salle: `Salle ${101 + classeIndex * 2 + (slotIndex % 2)}`,
        });
      }
    }
  }
  await prisma.creneau.createMany({ data: creneauxBatch });

  // ─── Compteurs, audit ─────────────────────────────────────────────────────

  await prisma.sequence.createMany({
    data: [
      { ecoleId: ecole.id, cle: 'MATRICULE:2025', valeur: matriculeSeq },
      { ecoleId: ecole.id, cle: 'RECU:2025', valeur: recuSeq2025 },
      { ecoleId: ecole.id, cle: 'RECU:2026', valeur: recuSeq2026 },
      { ecoleId: ecole.id, cle: 'RECU:2027', valeur: 0 },
    ],
  });

  const admin = utilisateurs['admin@le-phare.ci']!;
  await prisma.journalAudit.createMany({
    data: [
      {
        ecoleId: ecole.id,
        utilisateurId: admin.id,
        utilisateurNom: `${admin.prenom} ${admin.nom}`,
        role: 'admin',
        action: 'etablissement.initialiser',
        entite: 'Ecole',
        entiteId: ecole.id,
        apres: { nom: ecole.nom, slug: ecole.slug },
        createdAt: new Date('2025-09-01T08:00:00Z'),
      },
      {
        ecoleId: ecole.id,
        utilisateurId: admin.id,
        utilisateurNom: `${admin.prenom} ${admin.nom}`,
        role: 'admin',
        action: 'annee.creer',
        entite: 'AnneeScolaire',
        entiteId: annee.id,
        apres: { libelle: annee.libelle },
        createdAt: new Date('2025-09-01T08:05:00Z'),
      },
      {
        ecoleId: ecole.id,
        utilisateurId: utilisateurs['secretaire@le-phare.ci']!.id,
        utilisateurNom: 'Estelle Konan',
        role: 'secretaire',
        action: 'eleves.importer',
        entite: 'Eleve',
        apres: { nombre: eleves.length },
        createdAt: new Date('2025-09-15T10:30:00Z'),
      },
      {
        ecoleId: ecole.id,
        utilisateurId: utilisateurs['directeur@le-phare.ci']!.id,
        utilisateurNom: 'Aminata Bamba',
        role: 'directeur',
        action: 'periode.verrouiller',
        entite: 'Periode',
        entiteId: periode1.id,
        apres: { nom: periode1.nom, verrouillee: true },
        createdAt: new Date('2025-12-20T09:15:00Z'),
      },
      {
        ecoleId: ecole.id,
        utilisateurId: utilisateurs['comptable@le-phare.ci']!.id,
        utilisateurNom: 'Patrick Yao',
        role: 'comptable',
        action: 'paiements.import',
        entite: 'Paiement',
        apres: { recus2025: recuSeq2025, recus2026: recuSeq2026 },
        createdAt: new Date('2026-01-20T16:40:00Z'),
      },
    ],
  });

  // ─── Résumé ───────────────────────────────────────────────────────────────

  const [nbEleves, nbNotes, nbPaiements, nbPresences, nbCreneaux] = await Promise.all([
    prisma.eleve.count(),
    prisma.note.count(),
    prisma.paiement.count(),
    prisma.presence.count(),
    prisma.creneau.count(),
  ]);

  console.log('');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('  Seed Scolango v2 terminé');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`  École        : ${ecole.nom} (${ecole.slug})`);
  console.log(`  Année        : ${annee.libelle}`);
  console.log(`  Classes      : ${classes.map((c) => c.nom).join(', ')}`);
  console.log(`  Élèves       : ${nbEleves}`);
  console.log(`  Notes        : ${nbNotes} (2 périodes)`);
  console.log(`  Paiements    : ${nbPaiements}`);
  console.log(`  Présences    : ${nbPresences}`);
  console.log(`  Créneaux     : ${nbCreneaux}`);
  console.log('');
  console.log(`  Mot de passe de tous les comptes de démo : ${DEMO_PASSWORD}`);
  console.log('  Comptes :');
  console.log('    admin@le-phare.ci        (admin)');
  console.log('    directeur@le-phare.ci    (directeur)');
  console.log('    censeur@le-phare.ci      (censeur)');
  console.log('    surveillant@le-phare.ci  (surveillant)');
  console.log('    secretaire@le-phare.ci   (secrétaire)');
  console.log('    comptable@le-phare.ci    (comptable)');
  console.log('    prof.maths@le-phare.ci   (enseignant)');
  console.log('    parent1@le-phare.ci      (parent)');
  console.log('    eleve1@le-phare.ci       (élève)');
  console.log('');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
