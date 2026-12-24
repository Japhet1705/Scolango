const nombreFr = new Intl.NumberFormat('fr-FR');

export function formatMontant(montant: number, devise = 'FCFA'): string {
  // À l'affichage, le code ISO XOF est rendu par son nom courant : FCFA.
  const libelle = devise === 'XOF' ? 'FCFA' : devise;
  return `${nombreFr.format(Math.round(montant))} ${libelle}`;
}

export function formatNombre(valeur: number): string {
  return nombreFr.format(valeur);
}

export function formatDecimal(valeur: number, decimales = 2): string {
  return valeur.toFixed(decimales).replace('.', ',');
}

const dateCourte = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
const dateHeure = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDate(valeur: string | Date): string {
  return dateCourte.format(new Date(valeur));
}

export function formatDateHeure(valeur: string | Date): string {
  return dateHeure.format(new Date(valeur));
}

export function initiales(prenom: string, nom: string): string {
  return `${prenom.trim().charAt(0)}${nom.trim().charAt(0)}`.toUpperCase();
}

export function nomComplet(personne: { prenom: string; nom: string }): string {
  return `${personne.prenom} ${personne.nom}`;
}

const ACTIONS_AUDIT: Record<string, string> = {
  'auth.connexion': 'Connexion',
  'auth.echec_connexion': 'Échec de connexion',
  'etablissement.initialiser': 'Initialisation de l’établissement',
  'annee.creer': 'Création d’une année scolaire',
  'eleves.importer': 'Import d’élèves',
  'eleve.creer': 'Inscription d’un élève',
  'eleve.modifier': 'Modification d’un élève',
  'eleve.statut': 'Changement de statut d’inscription',
  'classe.creer': 'Création d’une classe',
  'classe.modifier': 'Modification d’une classe',
  'classe.supprimer': 'Suppression d’une classe',
  'matiere.creer': 'Création d’une matière',
  'matiere.modifier': 'Modification d’une matière',
  'matiere.supprimer': 'Suppression d’une matière',
  'utilisateur.creer': 'Création d’un compte',
  'utilisateur.modifier': 'Modification d’un compte',
  'utilisateur.reinitialiser': 'Réinitialisation d’un mot de passe',
  'periode.verrouiller': 'Verrouillage d’une période',
  'paiements.import': 'Import de paiements',
};

export function libelleAction(action: string): string {
  return ACTIONS_AUDIT[action] ?? action;
}

const LIBELLES_STATUT_SOLDE: Record<string, string> = {
  solde: 'Soldé',
  partiel: 'Partiel',
  impaye: 'Impayé',
  trop_percu: 'Trop-perçu',
};

export function libelleStatutSolde(statut: string): string {
  return LIBELLES_STATUT_SOLDE[statut] ?? statut;
}

const LIBELLES_MODE: Record<string, string> = {
  Wave: 'Wave',
  OrangeMoney: 'Orange Money',
  MTN: 'MTN MoMo',
  Especes: 'Espèces',
  Cheque: 'Chèque',
  Virement: 'Virement',
};

export function libelleModePaiement(mode: string): string {
  return LIBELLES_MODE[mode] ?? mode;
}

const LIBELLES_STATUT_INSCRIPTION: Record<string, string> = {
  actif: 'Actif',
  transfere: 'Transféré',
  abandon: 'Abandon',
  exclu: 'Exclu',
  diplome: 'Diplômé',
};

export function libelleStatutInscription(statut: string): string {
  return LIBELLES_STATUT_INSCRIPTION[statut] ?? statut;
}

const LIBELLES_DISCIPLINE: Record<string, string> = {
  avertissement: 'Avertissement',
  blame: 'Blâme',
  exclusion: 'Exclusion',
  autre: 'Autre',
};

export function libelleDiscipline(type: string): string {
  return LIBELLES_DISCIPLINE[type] ?? type;
}
