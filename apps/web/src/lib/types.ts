import type { Permission, Role } from '@scolango/domain';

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
  niveau: { id: string; libelle: string; ordre: number; cycle: { code: string; libelle: string } };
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
  niveaux: Array<{
    id: string;
    libelle: string;
    ordre: number;
    cycle: { code: string; libelle: string };
  }>;
  series: Array<{ id: string; code: string; libelle: string | null; niveauId: string }>;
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

export type { Permission, Role };
