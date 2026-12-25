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

export function versDate(valeur: string | Date): Date {
  if (valeur instanceof Date) return valeur;
  // Les dates sans heure (« 2008-03-15 ») sont des dates calendaires : les lire en heure locale,
  // sinon l'affichage décale d'un jour dans les fuseaux à l'ouest de UTC.
  return /^\d{4}-\d{2}-\d{2}$/.test(valeur) ? new Date(`${valeur}T00:00:00`) : new Date(valeur);
}

export function formatDate(valeur: string | Date): string {
  return dateCourte.format(versDate(valeur));
}

export function formatDateHeure(valeur: string | Date): string {
  return dateHeure.format(versDate(valeur));
}

const dateLongue = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

export function formatDateLongue(valeur: string | Date): string {
  return dateLongue.format(versDate(valeur));
}

/** Date locale du jour au format « AAAA-MM-JJ » (sans décalage UTC). */
export function dateLocaleIso(date = new Date()): string {
  const annee = date.getFullYear();
  const mois = String(date.getMonth() + 1).padStart(2, '0');
  const jour = String(date.getDate()).padStart(2, '0');
  return `${annee}-${mois}-${jour}`;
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
  'periode.creer': 'Création d’une période',
  'periode.modifier': 'Modification d’une période',
  'periode.verrouiller': 'Verrouillage d’une période',
  'periode.deverrouiller': 'Déverrouillage d’une période',
  'periode.supprimer': 'Suppression d’une période',
  'notes.saisir': 'Saisie de notes',
  'notes.importer': 'Import de notes',
  'appreciation.enregistrer': 'Appréciation enregistrée',
  'presences.appel': 'Appel enregistré',
  'presence.justifier': 'Justification d’absence',
  'discipline.creer': 'Événement de discipline',
  'discipline.modifier': 'Modification d’un événement de discipline',
  'discipline.supprimer': 'Suppression d’un événement de discipline',
  'creneau.creer': 'Création d’un créneau',
  'creneau.modifier': 'Modification d’un créneau',
  'creneau.supprimer': 'Suppression d’un créneau',
  'finance.paiement': 'Encaissement d’un paiement',
  'finance.annulation': 'Annulation d’un paiement',
  'finance.remise.creer': 'Création d’une remise',
  'finance.remise.modifier': 'Modification d’une remise',
  'finance.frais.modifier': 'Modification des frais d’une classe',
  'paiements.import': 'Import de paiements',
  'annee.cloturer': 'Clôture d’année scolaire',
  'eleve.inscrire': 'Réinscription d’un élève',
  'eleve.changer_classe': 'Changement de classe',
};

const LIBELLES_STATUT_PRESENCE: Record<string, string> = {
  present: 'Présent',
  absent: 'Absent',
  retard: 'Retard',
};

export function libelleStatutPresence(statut: string): string {
  return LIBELLES_STATUT_PRESENCE[statut] ?? statut;
}

const LIBELLES_TYPE_DISCIPLINE: Record<string, string> = {
  avertissement: 'Avertissement',
  blame: 'Blâme',
  exclusion: 'Exclusion',
  autre: 'Autre',
};

export function libelleTypeDiscipline(type: string): string {
  return LIBELLES_TYPE_DISCIPLINE[type] ?? type;
}

/** Jours de classe affichés (1 = lundi … 6 = samedi). */
export const JOURS_AFFICHES = [1, 2, 3, 4, 5, 6] as const;

const NOMS_JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

export function libelleJour(jour: number): string {
  return NOMS_JOURS[jour] ?? `Jour ${jour}`;
}

const LIBELLES_TYPE_NOTE: Record<string, string> = {
  interro1: 'Interro. 1',
  interro2: 'Interro. 2',
  devoir: 'Devoir',
  composition: 'Composition',
  examen: 'Examen',
};

export function libelleTypeNote(type: string): string {
  return LIBELLES_TYPE_NOTE[type] ?? type;
}

const ABREGES_TYPE_NOTE: Record<string, string> = {
  interro1: 'I1',
  interro2: 'I2',
  devoir: 'D',
  composition: 'C',
  examen: 'E',
};

export function abregeTypeNote(type: string): string {
  return ABREGES_TYPE_NOTE[type] ?? type;
}

/** Note sur 20 sans zéro superflu : 14.5 → « 14,5 », 12 → « 12 ». */
export function formatNote(valeur: number): string {
  return Number.isInteger(valeur) ? String(valeur) : String(Math.round(valeur * 100) / 100).replace('.', ',');
}

const LIBELLES_TYPE_PERIODE: Record<string, string> = {
  trimestre: 'Trimestre',
  semestre: 'Semestre',
  examen: 'Examen',
};

export function libelleTypePeriode(type: string): string {
  return LIBELLES_TYPE_PERIODE[type] ?? type;
}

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

const LIBELLES_TYPE_PAIEMENT: Record<string, string> = {
  inscription: 'Inscription',
  scolarite: 'Scolarité',
  autre: 'Autre',
};

export function libelleTypePaiement(type: string): string {
  return LIBELLES_TYPE_PAIEMENT[type] ?? type;
}

const LIBELLES_STATUT_PAIEMENT: Record<string, string> = {
  valide: 'Validé',
  annule: 'Annulé',
};

export function libelleStatutPaiement(statut: string): string {
  return LIBELLES_STATUT_PAIEMENT[statut] ?? statut;
}

const LIBELLES_STATUT_ECHEANCE: Record<string, string> = {
  payee: 'Payée',
  partielle: 'Partielle',
  en_retard: 'En retard',
  a_venir: 'À venir',
};

export function libelleStatutEcheance(statut: string): string {
  return LIBELLES_STATUT_ECHEANCE[statut] ?? statut;
}
