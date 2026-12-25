import type { Permission, Role, TypeNote } from '@scolango/domain';

export interface AuthUser {
  id: string;
  email: string;
  nom: string;
  prenom: string;
  role: Role;
  telephone: string | null;
  photoPath: string | null;
  specialite: string | null;
  ecoleId: string;
  ecole: { id: string; nom: string; slug: string; devise: string } | null;
}

export interface DemoAccounts {
  password: string;
  accounts: Array<{ email: string; role: Role; nom: string }>;
}

export interface HealthInfo {
  status: string;
  app: string;
  version: string;
  db: 'up' | 'down';
  demoMode: boolean;
  time: string;
}

export interface DashboardData {
  ecole: { id: string; nom: string; slug: string; ville: string | null; pays: string; devise: string };
  annee: { id: string; libelle: string } | null;
  kpis: {
    eleves: number;
    classes: number;
    enseignants: number;
    matieres: number;
    tauxRecouvrement: number;
    factureTotale: number;
    encaisse: number;
    resteAEncaisser: number;
  };
  effectifsParClasse: Array<{
    classeId: string;
    nom: string;
    niveau: string;
    serie: string | null;
    effectif: number;
    filles: number;
    garcons: number;
  }>;
  repartitionSexe: { filles: number; garcons: number };
  moyennesParPeriode: Array<{
    periodeId: string;
    nom: string;
    ordre: number;
    moyenne: number | null;
    effectif: number;
  }>;
  dernieresInscriptions: Array<{
    id: string;
    dateEntree: string;
    eleve: { id: string; nom: string; prenom: string; matricule: string };
    classe: { nom: string };
  }>;
  dernieresActivites: Array<{
    id: string;
    createdAt: string;
    utilisateurNom: string;
    role: Role | null;
    action: string;
    entite: string;
    entiteId: string | null;
  }>;
}

export type StatutInscription = 'actif' | 'transfere' | 'abandon' | 'exclu' | 'diplome';

export interface EleveListItem {
  id: string;
  matricule: string;
  nom: string;
  prenom: string;
  sexe: 'M' | 'F';
  dateNaissance: string;
  telephone: string | null;
  photoPath: string | null;
  classe: { id: string; nom: string } | null;
  statut: StatutInscription | null;
  anneeScolaire: { id: string; libelle: string } | null;
  tuteur: { id: string; nom: string; prenom: string; lien: string; telephone: string | null } | null;
}

export interface ElevesPage {
  data: EleveListItem[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  anneeScolaireId: string | null;
}

export interface ClasseItem {
  id: string;
  nom: string;
  capacite: number | null;
  effectif: number;
  anneeScolaire?: { id: string; libelle: string };
  niveau: { id: string; libelle: string; ordre: number; cycle: { id: string; code: string; libelle: string } };
  serie: { id: string; code: string; libelle: string | null } | null;
  profPrincipal: { id: string; nom: string; prenom: string; specialite: string | null } | null;
  matieres: Array<{
    id: string;
    coefficient: number;
    matiere: { id: string; code: string; nom: string; groupe: string | null };
    enseignant: { id: string; nom: string; prenom: string } | null;
  }>;
  frais: {
    montantInscription: number;
    montantScolarite: number;
    echeances: Array<{ id: string; libelle: string; montant: number; dateLimite: string; ordre: number }>;
  } | null;
}

export interface EleveDetail {
  eleve: {
    id: string;
    matricule: string;
    nom: string;
    prenom: string;
    sexe: 'M' | 'F';
    dateNaissance: string;
    lieuNaissance: string | null;
    telephone: string | null;
    adresse: string | null;
    photoPath: string | null;
    createdAt: string;
  };
  inscriptions: Array<{
    id: string;
    statut: StatutInscription;
    dateEntree: string;
    dateSortie: string | null;
    motif: string | null;
    decisionFinAnnee: string | null;
    classe: { id: string; nom: string; niveau: { libelle: string }; serie: { code: string } | null };
    anneeScolaire: { id: string; libelle: string; active: boolean };
  }>;
  tuteurs: Array<{
    prioritaire: boolean;
    tuteur: {
      id: string;
      nom: string;
      prenom: string;
      lien: string;
      telephone: string | null;
      email: string | null;
      profession: string | null;
    };
  }>;
  finance: {
    montantInscription: number;
    montantScolarite: number;
    remises: number;
    facture: number;
    montantDu: number;
    paye: number;
    solde: number;
    statut: 'solde' | 'partiel' | 'impaye' | 'trop_percu';
    paiements: Array<{
      id: string;
      montant: number;
      datePaiement: string;
      mode: string;
      type: string;
      recuNumero: string;
      statut: string;
    }>;
  } | null;
  discipline: Array<{
    id: string;
    date: string;
    type: string;
    motif: string;
    sanction: string | null;
    dureeJours: number | null;
  }>;
  compteurs: { notes: number; presences: number };
}

export interface UtilisateurItem {
  id: string;
  email: string;
  nom: string;
  prenom: string;
  role: Role;
  telephone: string | null;
  specialite: string | null;
  actif: boolean;
  dernierAccesLe: string | null;
  createdAt: string;
}

export interface JournalPage {
  data: Array<{
    id: string;
    createdAt: string;
    utilisateurNom: string;
    role: Role | null;
    action: string;
    entite: string;
    entiteId: string | null;
    ip: string | null;
  }>;
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface ParametresEcole {
  mentions: { tb: number; b: number; ab: number; passable: number };
  decisions: { admis: number; passageConditionnel: number; redouble: number };
  joursClasse: number[];
  feries: string[];
  prefixes: { matricule: string; recu: string };
  notation: { poidsDevoirs: number; poidsCompositions: number };
  affectations: Array<{ niveauId: string; matiereId: string; enseignantId: string }>;
}

export interface EtablissementInfo {
  ecole: {
    id: string;
    nom: string;
    slug: string;
    adresse: string | null;
    ville: string | null;
    pays: string;
    devise: string;
    telephone: string | null;
    email: string | null;
    dateCartes: string | null;
    logoPath: string | null;
    signaturePath: string | null;
    cachetPath: string | null;
    parametres: ParametresEcole;
  };
  annees: Array<{
    id: string;
    libelle: string;
    dateDebut: string;
    dateFin: string;
    active: boolean;
    clotureeLe: string | null;
  }>;
  anneeActive: { id: string; libelle: string; dateDebut: string; dateFin: string; active: boolean; clotureeLe: string | null } | null;
}

export interface Referentiel {
  cycles: Array<{
    id: string;
    code: string;
    libelle: string;
    ministere: string | null;
    dren: string | null;
    iep: string | null;
    nbNiveaux: number;
  }>;
  niveaux: Array<{
    id: string;
    libelle: string;
    ordre: number;
    cycleId: string;
    cycle: { id: string; code: string; libelle: string };
    nbClasses: number;
    nbSeries: number;
  }>;
  series: Array<{ id: string; code: string; libelle: string | null; niveauId: string; nbClasses: number }>;
  matieres: Array<{ id: string; code: string; nom: string; groupe: string | null }>;
  enseignants: Array<{ id: string; nom: string; prenom: string; specialite: string | null }>;
  annees: Array<{ id: string; libelle: string; active: boolean }>;
}

export interface CreerClassePayload {
  nom: string;
  anneeScolaireId: string;
  niveauId: string;
  serieId?: string;
  capacite?: number;
  profPrincipalId?: string;
  matieres: Array<{ matiereId: string; coefficient: number; enseignantId?: string }>;
  frais?: { montantInscription: number; montantScolarite: number };
}

export interface CreerElevePayload {
  nom: string;
  prenom: string;
  sexe: 'M' | 'F';
  dateNaissance: string;
  lieuNaissance?: string;
  telephone?: string;
  adresse?: string;
  tuteur?: {
    nom: string;
    prenom: string;
    lien: string;
    telephone?: string;
    email?: string;
  };
  inscription: { classeId: string; anneeScolaireId: string };
}

export interface MatiereItem {
  id: string;
  code: string;
  nom: string;
  groupe: string | null;
  utilisations: number;
  classes: number;
}

export interface ModifierClassePayload {
  nom: string;
  niveauId: string;
  serieId: string | null;
  capacite: number | null;
  profPrincipalId: string | null;
  matieres: Array<{ matiereId: string; coefficient: number; enseignantId?: string }>;
  frais: { montantInscription: number; montantScolarite: number } | null;
}

export interface ModifierElevePayload {
  nom: string;
  prenom: string;
  sexe: 'M' | 'F';
  dateNaissance: string;
  lieuNaissance: string | null;
  telephone: string | null;
  adresse: string | null;
  tuteur?: {
    id?: string;
    nom: string;
    prenom: string;
    lien: string;
    telephone: string | null;
    email: string | null;
  };
}

export interface ChangerStatutPayload {
  statut: StatutInscription;
  motif?: string;
  dateSortie?: string;
}

export interface LigneImportEleve {
  numero: number;
  valide: boolean;
  erreurs: string[];
  eleve: { nom: string; prenom: string; sexe: string; dateNaissance: string };
  classe: string;
  classeId: string | null;
}

export interface RapportImportEleves {
  dryRun: boolean;
  colonnesManquantes: string[];
  colonnesIgnorees: string[];
  total: number;
  valides: number;
  invalides: number;
  importes: number;
  lignes: LigneImportEleve[];
  crees?: Array<{ id: string; matricule: string; nom: string; prenom: string; classe: string }>;
}

export interface CreerUtilisateurPayload {
  email: string;
  nom: string;
  prenom: string;
  role: Role;
  telephone: string | null;
  specialite: string | null;
  motDePasse?: string;
}

export type ModifierUtilisateurPayload = Partial<{
  email: string;
  nom: string;
  prenom: string;
  role: Role;
  telephone: string | null;
  specialite: string | null;
  actif: boolean;
}>;

export interface UtilisateurCree extends UtilisateurItem {
  motDePasseGenere: string | null;
}

// ─── Phase 3 : périodes, notes, bulletins ──────────────────────────────────

export type TypePeriode = 'trimestre' | 'semestre' | 'examen';

export interface PeriodeItem {
  id: string;
  nom: string;
  type: TypePeriode;
  ordre: number;
  dateDebut: string | null;
  dateFin: string | null;
  dateLimiteSaisie: string | null;
  dateConseil: string | null;
  verrouillee: boolean;
  coefficient: number;
  nbNotes: number;
}

export interface PeriodesResponse {
  anneeScolaireId: string | null;
  data: PeriodeItem[];
}

export interface CreerPeriodePayload {
  nom: string;
  type: TypePeriode;
  ordre?: number;
  dateDebut?: string | null;
  dateFin?: string | null;
  dateLimiteSaisie?: string | null;
  dateConseil?: string | null;
  coefficient?: number;
}

export type ModifierPeriodePayload = Partial<CreerPeriodePayload>;

export interface GrilleNoteEleve {
  id: string;
  matricule: string;
  nom: string;
  prenom: string;
  note: number | null;
  noteId: string | null;
  dateEvaluation: string | null;
}

export interface StatistiquesNotes {
  moyenne: number | null;
  min: number | null;
  max: number | null;
  nombreNotes: number;
  tauxReussite: number | null;
}

export interface GrilleNotes {
  classeMatiere: {
    id: string;
    coefficient: number;
    matiere: { id: string; code: string; nom: string };
    enseignant: { nom: string; prenom: string } | null;
    classe: { id: string; nom: string };
  };
  periode: { id: string; nom: string; verrouillee: boolean; dateLimiteSaisie: string | null };
  type: TypeNote;
  types: TypeNote[];
  eleves: GrilleNoteEleve[];
  statistiques: StatistiquesNotes;
  peutSaisir: boolean;
}

export interface EnregistrerNotesPayload {
  classeMatiereId: string;
  periodeId: string;
  type: TypeNote;
  notes: Array<{ eleveId: string; valeur: number | null }>;
}

export interface ImportNotesPayload {
  classeMatiereId: string;
  periodeId: string;
  type: TypeNote;
  csv: string;
}

export interface LigneImportNote {
  numero: number;
  matricule: string;
  valeur: number | null;
  eleve: { id: string; nom: string; prenom: string } | null;
  erreurs: string[];
}

export interface RapportImportNotes {
  colonnesManquantes: string[];
  total: number;
  valides: number;
  invalides: number;
  enregistrees: number;
  ignorees: number;
  lignes: LigneImportNote[];
}

export interface NoteBulletinItem {
  id: string;
  type: TypeNote;
  valeur: number;
  dateEvaluation: string | null;
}

export interface MatiereBulletinItem {
  classeMatiereId: string;
  matiereId: string;
  code: string;
  nom: string;
  coefficient: number;
  enseignant: string | null;
  notes: NoteBulletinItem[];
  moyenneDevoirs: number | null;
  moyenneCompositions: number | null;
  moyenne: number | null;
  points: number | null;
  nombreNotes: number;
  rang: number | null;
  appreciation: string | null;
}

export interface EleveBulletin {
  id: string;
  matricule: string;
  nom: string;
  prenom: string;
  sexe: string;
  dateNaissance: string;
  statut: StatutInscription;
  matieres: MatiereBulletinItem[];
  totalCoefficients: number;
  totalPoints: number;
  moyenneGenerale: number | null;
  rang: number | null;
  effectifClasse: number;
  effectifEvalues: number;
  mention: string | null;
  appreciationGenerale: string | null;
  absences: { total: number; justifiees: number; retards: number };
}

export interface BulletinClasseData {
  ecole: {
    id: string;
    nom: string;
    adresse: string | null;
    ville: string | null;
    pays: string;
    telephone: string | null;
    email: string | null;
  };
  annee: { id: string; libelle: string };
  periode: {
    id: string;
    nom: string;
    type: string;
    ordre: number;
    dateDebut: string | null;
    dateFin: string | null;
    dateLimiteSaisie: string | null;
    verrouillee: boolean;
  };
  classe: { id: string; nom: string; niveau: string; serie: string | null; effectif: number };
  matieres: Array<{
    classeMatiereId: string;
    code: string;
    nom: string;
    coefficient: number;
    enseignant: string | null;
  }>;
  eleves: EleveBulletin[];
  statistiques: {
    moyenneClasse: number | null;
    min: number | null;
    max: number | null;
    tauxReussite: number | null;
    parMatiere: Array<{
      classeMatiereId: string;
      moyenne: number | null;
      min: number | null;
      max: number | null;
      tauxReussite: number | null;
    }>;
  };
}

/** Réponse de `GET /api/bulletins/:eleveId` : le bulletin d'un seul élève. */
export interface BulletinEleveData {
  ecole: BulletinClasseData['ecole'];
  annee: BulletinClasseData['annee'];
  periode: BulletinClasseData['periode'];
  classe: BulletinClasseData['classe'];
  matieres: BulletinClasseData['matieres'];
  statistiques: BulletinClasseData['statistiques'];
  eleve: EleveBulletin;
}

export interface MesBulletins {
  annee: { id: string; libelle: string } | null;
  eleves: Array<{
    id: string;
    matricule: string;
    nom: string;
    prenom: string;
    classe: { id: string; nom: string } | null;
    statut: StatutInscription | null;
  }>;
  periodes: Array<{
    id: string;
    nom: string;
    ordre: number;
    dateDebut: string | null;
    dateFin: string | null;
    nbNotes: number;
  }>;
}

// ─── Phase 4 : vie scolaire (présences, discipline, emploi du temps) ───────

export type StatutPresence = 'present' | 'absent' | 'retard';
export type TypeEvenementDiscipline = 'avertissement' | 'blame' | 'exclusion' | 'autre';

export interface CreneauEmploiDuTemps {
  id: string;
  jour: number;
  heureDebut: string;
  heureFin: string;
  salle: string | null;
  matiere: { id: string; code: string; nom: string };
  enseignant: { id: string; nom: string; prenom: string } | null;
  classe: { id: string; nom: string };
}

export interface AppelEleve {
  id: string;
  matricule: string;
  nom: string;
  prenom: string;
  statut: StatutPresence | null;
  motif: string | null;
  justifie: boolean;
  presenceId: string | null;
}

export interface AppelJour {
  classe: { id: string; nom: string; effectif: number };
  date: string;
  jour: number;
  jourOuvre: boolean;
  creneau: CreneauEmploiDuTemps | null;
  creneauxJour: CreneauEmploiDuTemps[];
  eleves: AppelEleve[];
  statistiques: {
    effectif: number;
    appeles: number;
    presents: number;
    absents: number;
    retards: number;
    nonAppeles: number;
  };
  peutSaisir: boolean;
}

export interface LigneAppelPayload {
  eleveId: string;
  statut: StatutPresence;
  motif?: string | null;
  justifie?: boolean;
}

export interface EnregistrerAppelPayload {
  classeId: string;
  date: string;
  creneauId?: string | null;
  lignes: LigneAppelPayload[];
}

export interface ResumeAssiduite {
  absences: number;
  absencesJustifiees: number;
  absencesNonJustifiees: number;
  retards: number;
  joursOuvres: number;
  tauxPresence: number | null;
}

export interface SuiviPresenceEleve extends ResumeAssiduite {
  eleveId: string;
  matricule: string;
  nom: string;
  prenom: string;
}

export interface SuiviPresences {
  classe: { id: string; nom: string };
  periode: { id: string; nom: string } | null;
  du: string;
  au: string;
  joursOuvres: number;
  eleves: SuiviPresenceEleve[];
  statistiques: {
    effectif: number;
    absences: number;
    absencesJustifiees: number;
    absencesNonJustifiees: number;
    retards: number;
    tauxPresence: number | null;
  };
}

export interface EvenementPresenceEleve {
  id: string;
  date: string;
  statut: StatutPresence;
  motif: string | null;
  justifie: boolean;
  creneau: { heureDebut: string; heureFin: string; matiere: { code: string; nom: string } } | null;
}

export interface PresenceEleveDetail {
  eleve: {
    id: string;
    matricule: string;
    nom: string;
    prenom: string;
    statut: StatutInscription | null;
    classe: { id: string; nom: string } | null;
  };
  periode: { id: string; nom: string } | null;
  du: string | null;
  au: string | null;
  resume: ResumeAssiduite;
  evenements: EvenementPresenceEleve[];
}

export interface MesPresences {
  annee: { id: string; libelle: string } | null;
  eleves: Array<{
    id: string;
    matricule: string;
    nom: string;
    prenom: string;
    classe: { id: string; nom: string } | null;
    absences: number;
    absencesJustifiees: number;
    absencesNonJustifiees: number;
    retards: number;
    joursOuvres: number;
    tauxPresence: number | null;
    dernieres: Array<{ date: string; statut: StatutPresence; motif: string | null; justifie: boolean }>;
  }>;
}

export interface DisciplineItem {
  id: string;
  date: string;
  type: TypeEvenementDiscipline;
  motif: string;
  sanction: string | null;
  dureeJours: number | null;
  eleve: { id: string; nom: string; prenom: string; matricule: string; classe: { id: string; nom: string } | null };
  saisiPar: string | null;
}

export interface DisciplinePage {
  data: DisciplineItem[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface CreerDisciplinePayload {
  eleveId: string;
  date: string;
  type: TypeEvenementDiscipline;
  motif: string;
  sanction?: string | null;
  dureeJours?: number | null;
}

export interface ModifierDisciplinePayload {
  date?: string;
  type?: TypeEvenementDiscipline;
  motif?: string;
  sanction?: string | null;
  dureeJours?: number | null;
}

export interface EmploiDuTempsResponse {
  classe: { id: string; nom: string } | null;
  enseignant: { id: string; nom: string; prenom: string } | null;
  data: CreneauEmploiDuTemps[];
}

export interface CreerCreneauPayload {
  classeId: string;
  matiereId: string;
  enseignantId?: string | null;
  jour: number;
  heureDebut: string;
  heureFin: string;
  salle?: string | null;
}

// ─── Finance (P5) ────────────────────────────────────────────────────────────

export type StatutSolde = 'solde' | 'partiel' | 'impaye' | 'trop_percu';
export type StatutEcheance = 'payee' | 'partielle' | 'en_retard' | 'a_venir';
export type ModePaiement = 'Wave' | 'OrangeMoney' | 'MTN' | 'Especes' | 'Cheque' | 'Virement';
export type TypePaiement = 'inscription' | 'scolarite' | 'autre';

export interface SituationFinanciereLigne {
  eleveId: string;
  matricule: string;
  nom: string;
  prenom: string;
  sexe: string;
  classe: { id: string; nom: string } | null;
  facture: number;
  remise: number;
  montantDu: number;
  paye: number;
  solde: number;
  statut: StatutSolde;
}

export interface StatistiquesSituation {
  effectif: number;
  factureTotale: number;
  remisesTotales: number;
  montantDuTotal: number;
  encaisse: number;
  reste: number;
  tauxRecouvrement: number;
  impayes: number;
  partiels: number;
  soldes: number;
  tropPercus: number;
}

export interface SituationFinanciereResponse {
  annee: { id: string; libelle: string } | null;
  devise: string;
  statistiques: StatistiquesSituation;
  data: SituationFinanciereLigne[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface PaiementItem {
  id: string;
  eleveId: string;
  montant: number;
  type: TypePaiement;
  datePaiement: string;
  mode: ModePaiement;
  reference: string | null;
  recuNumero: string;
  statut: 'valide' | 'annule';
  annuleLe: string | null;
  motifAnnulation: string | null;
  createdAt: string;
  caissier: { id: string; nom: string; prenom: string } | null;
  echeance: { id: string; libelle: string } | null;
  eleve: { id: string; nom: string; prenom: string; matricule: string };
  classe: { id: string; nom: string } | null;
}

export interface PaiementsResponse {
  annee: { id: string; libelle: string } | null;
  devise: string;
  data: PaiementItem[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  statistiques: { total: number; encaisse: number; nbEncaisse: number; nbAnnules: number };
}

export interface CreerPaiementPayload {
  eleveId: string;
  montant: number;
  type: TypePaiement;
  datePaiement: string;
  mode: ModePaiement;
  reference?: string | null;
  echeanceId?: string | null;
  cleIdempotence?: string;
}

export interface EcheanceFinanciere {
  id: string;
  libelle: string;
  montant: number;
  dateLimite: string;
  ordre: number;
  paye: number;
  statut: StatutEcheance;
}

export interface RemiseDetail {
  id: string;
  type: 'montant' | 'pourcentage';
  valeur: number;
  motif: string;
  actif: boolean;
  createdAt: string;
  autorisePar: { nom: string; prenom: string } | null;
}

export interface DossierFinancier {
  annee: { id: string; libelle: string };
  devise: string;
  eleve: {
    id: string;
    matricule: string;
    nom: string;
    prenom: string;
    sexe: string;
    dateNaissance: string;
    statutInscription: string;
    classe: { id: string; nom: string };
  };
  frais: {
    montantInscription: number;
    montantScolarite: number;
    facture: number;
    remiseTotale: number;
    montantDu: number;
  };
  remises: RemiseDetail[];
  echeances: EcheanceFinanciere[];
  paiements: PaiementItem[];
  resume: {
    facture: number;
    remiseTotale: number;
    montantDu: number;
    paye: number;
    solde: number;
    statut: StatutSolde;
  };
}

export interface RemiseItem {
  id: string;
  eleveId: string;
  type: 'montant' | 'pourcentage';
  valeur: number;
  motif: string;
  actif: boolean;
  createdAt: string;
  autorisePar: { nom: string; prenom: string } | null;
  eleve: { id: string; nom: string; prenom: string; matricule: string };
  classe: { id: string; nom: string } | null;
}

export interface RemisesResponse {
  annee: { id: string; libelle: string } | null;
  data: RemiseItem[];
}

export interface CreerRemisePayload {
  eleveId: string;
  type: 'montant' | 'pourcentage';
  valeur: number;
  motif: string;
}

export interface FraisClasseItem {
  id: string;
  nom: string;
  niveau: { id: string; libelle: string };
  serie: { code: string } | null;
  effectif: number;
  frais: { id: string; montantInscription: number; montantScolarite: number; facture: number } | null;
  echeances: EcheanceFinanciere[];
}

export interface FraisClassesResponse {
  annee: { id: string; libelle: string } | null;
  devise: string;
  classes: FraisClasseItem[];
}

export interface ModifierFraisPayload {
  montantInscription: number;
  montantScolarite: number;
  echeances?: Array<{ libelle: string; montant: number; dateLimite: string }>;
}

export interface MesFinancesEleve {
  eleveId: string;
  matricule: string;
  nom: string;
  prenom: string;
  classe: { id: string; nom: string } | null;
  statutInscription: string;
  resume: {
    facture: number;
    remiseTotale: number;
    montantDu: number;
    paye: number;
    solde: number;
    statut: StatutSolde;
  };
  echeances: EcheanceFinanciere[];
  derniersPaiements: Array<{
    id: string;
    montant: number;
    type: TypePaiement;
    datePaiement: string;
    mode: ModePaiement;
    recuNumero: string;
    statut: 'valide' | 'annule';
    echeance: { id: string; libelle: string } | null;
  }>;
}

export interface MesFinancesResponse {
  annee: { id: string; libelle: string } | null;
  devise: string;
  eleves: MesFinancesEleve[];
}

// ─── Pilotage & clôture (P6) ────────────────────────────────────────────────

export type Decision = 'admis' | 'passage_conditionnel' | 'redouble' | 'exclusion';

export interface StatsMoyennes {
  effectif: number;
  evalues: number;
  moyenne: number | null;
  min: number | null;
  max: number | null;
  tauxReussite: number | null;
  mentions: Record<string, number>;
}

export interface AnneeResume {
  id: string;
  libelle: string;
  dateDebut: string;
  dateFin: string;
  active: boolean;
  clotureeLe: string | null;
}

export interface ImpayeEleve {
  eleveId: string;
  matricule: string;
  nom: string;
  prenom: string;
  classe: { id: string; nom: string } | null;
  tuteur: { nom: string; prenom: string; telephone: string | null; lien: string } | null;
  montantEchu: number;
  soldeTotal: number;
  joursRetardMax: number;
  echeances: Array<{ libelle: string; dateLimite: string; reste: number; joursRetard: number }>;
}

export interface StatistiquesPilotage {
  annee: AnneeResume;
  annees: AnneeResume[];
  devise: string;
  effectifs: {
    total: number;
    filles: number;
    garcons: number;
    parClasse: Array<{ classeId: string; nom: string; effectif: number; filles: number; garcons: number }>;
  };
  reussite: {
    parPeriode: Array<StatsMoyennes & { periodeId: string; nom: string; ordre: number }>;
    parClasse: Array<StatsMoyennes & { classeId: string; nom: string }>;
    globale: StatsMoyennes;
  };
  finances: {
    factureTotale: number;
    remisesTotales: number;
    montantDuTotal: number;
    encaisse: number;
    reste: number;
    tauxRecouvrement: number;
    parClasse: Array<{
      classeId: string;
      nom: string;
      effectif: number;
      facture: number;
      remise: number;
      montantDu: number;
      encaisse: number;
      reste: number;
      tauxRecouvrement: number;
    }>;
    parMode: Array<{ mode: string; montant: number; nb: number }>;
  };
  assiduite: {
    joursOuvres: number;
    absences: number;
    absencesJustifiees: number;
    absencesNonJustifiees: number;
    retards: number;
    tauxPresence: number | null;
    parClasse: Array<{
      classeId: string;
      nom: string;
      absences: number;
      absencesJustifiees: number;
      absencesNonJustifiees: number;
      retards: number;
      tauxPresence: number | null;
    }>;
  };
  discipline: { total: number; parType: Record<string, number> };
  impayes: { disponible: boolean; total: number; montant: number; liste: ImpayeEleve[] };
}

export interface ClasseSuivante {
  sourceId: string;
  nom: string;
  niveau: string;
  ordre: number;
  serie: string | null;
  serieId: string | null;
}

export interface PeriodeSuivante {
  nom: string;
  type: string;
  ordre: number;
  dateDebut: string | null;
  dateFin: string | null;
  dateLimiteSaisie: string | null;
  coefficient: number;
}

export interface ApercuEleveCloture {
  inscriptionId: string;
  eleveId: string;
  matricule: string;
  nom: string;
  prenom: string;
  classe: { id: string; nom: string };
  moyenneAnnuelle: number | null;
  decisionProposee: Decision | null;
  reinscrire: boolean;
  classeCibleId: string | null;
}

export interface ApercuCloture {
  annee: AnneeResume;
  anneeSuivante: { libelle: string; dateDebut: string; dateFin: string };
  classesSuivantes: ClasseSuivante[];
  periodes: PeriodeSuivante[];
  eleves: ApercuEleveCloture[];
}

export interface DecisionCloturePayload {
  inscriptionId: string;
  decision: Decision | null;
  reinscrire: boolean;
  classeCibleId: string | null;
}

export interface CloturePayload {
  anneeSuivante: { libelle: string; dateDebut: string; dateFin: string };
  eleves: DecisionCloturePayload[];
}

export interface ClotureResultat {
  anneeCloturee: { id: string; libelle: string };
  anneeSuivante: { id: string; libelle: string; dateDebut: string; dateFin: string };
  classesClonnees: number;
  periodesCreees: number;
  reinscrits: number;
  nonReinscrits: number;
}

export interface ArchivesAnnee {
  annee: AnneeResume;
  peutImprimerBulletins: boolean;
  classes: Array<{ id: string; nom: string; niveau: string; serie: string | null; effectif: number }>;
  periodes: Array<{ id: string; nom: string; ordre: number; type: string; verrouillee: boolean }>;
}

export interface InscriptionOptionAnnee {
  id: string;
  libelle: string;
  active: boolean;
  clotureeLe: string | null;
  dateDebut: string;
  dateFin: string;
  dejaInscrit: boolean;
  classes: Array<{ id: string; nom: string; niveau: string; serie: string | null }>;
}

// ─── États financiers (P6.5) ────────────────────────────────────────────────

export interface SousSeuilLigne {
  eleveId: string;
  matricule: string;
  nom: string;
  prenom: string;
  classe: { id: string; nom: string };
  cycle: { id: string; libelle: string } | null;
  montantDu: number;
  paye: number;
  reste: number;
  pourcentage: number;
  tuteur: { nom: string; prenom: string; telephone: string | null; lien: string } | null;
}

export interface SousSeuilResponse {
  annee: { id: string; libelle: string };
  devise: string;
  mode: 'montant' | 'pourcentage';
  seuil: number;
  effectif: number;
  nbSousSeuil: number;
  montantDuTotal: number;
  payeTotal: number;
  resteTotal: number;
  data: SousSeuilLigne[];
}

export interface EtatInscriptionsResponse {
  annee: { id: string; libelle: string };
  devise: string;
  classes: Array<{
    classeId: string;
    classe: string;
    cycle: { id: string; libelle: string } | null;
    effectif: number;
    du: number;
    encaisse: number;
    reste: number;
    taux: number | null;
  }>;
  total: { effectif: number; du: number; encaisse: number; reste: number; taux: number | null };
}

export interface BilanTotaux {
  facture: number;
  remise: number;
  montantDu: number;
  encaisse: number;
  reste: number;
  taux: number | null;
}

export interface BilanParCycleResponse {
  annee: { id: string; libelle: string };
  devise: string;
  cycles: Array<
    BilanTotaux & {
      cycleId: string;
      libelle: string;
      niveaux: Array<
        BilanTotaux & {
          niveauId: string;
          libelle: string;
          ordre: number;
          classes: Array<BilanTotaux & { classeId: string; nom: string; effectif: number }>;
        }
      >;
    }
  >;
  total: BilanTotaux & { effectif: number };
}

export interface CaisseResponse {
  date: string;
  annee: { id: string; libelle: string } | null;
  devise: string;
  encaissements: { nb: number; montant: number };
  annulations: { nb: number; montant: number };
  net: number;
  parMode: Array<{
    mode: string;
    nbEncaisse: number;
    montantEncaisse: number;
    nbAnnules: number;
    montantAnnule: number;
    net: number;
  }>;
  journal: Array<{
    id: string;
    heure: string;
    recuNumero: string;
    eleve: { nom: string; prenom: string; matricule: string };
    classe: string | null;
    type: string;
    mode: string;
    montant: number;
    statut: string;
    motifAnnulation: string | null;
  }>;
}

export interface EcolesListeResponse {
  data: Array<{
    id: string;
    nom: string;
    slug: string;
    ville: string | null;
    pays: string;
    devise: string;
    telephone: string | null;
    email: string | null;
    createdAt: string;
    nbEleves: number;
    nbUtilisateurs: number;
    nbAnnees: number;
    anneeActive: { id: string; libelle: string; dateDebut: string; dateFin: string } | null;
  }>;
}

export interface CreerEcolePayload {
  nom: string;
  slug: string;
  adresse?: string;
  ville?: string;
  pays?: string;
  devise?: string;
  telephone?: string;
  email?: string;
  annee: { libelle: string; dateDebut: string; dateFin: string };
  admin: { nom: string; prenom: string; email: string };
}

export interface CreerEcoleResponse {
  ecole: { id: string; nom: string; slug: string; ville: string | null; pays: string; devise: string; email: string | null };
  annee: { id: string; libelle: string };
  admin: { id: string; email: string; nom: string; prenom: string; motDePasseGenere: string };
}

export interface PerformanceEleveResponse {
  eleve: { id: string; nom: string; prenom: string; matricule: string; classe: string };
  annee: { id: string; libelle: string };
  points: Array<{
    periodeId: string;
    nom: string;
    ordre: number;
    type: TypePeriode;
    moyenneEleve: number | null;
    moyenneClasse: number | null;
    rang: number | null;
    effectif: number;
    mention: string | null;
  }>;
}

export type { Permission, Role, TypeNote };
