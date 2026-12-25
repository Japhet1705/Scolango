/**
 * Rôles et permissions de Scolango.
 *
 * Une permission est une chaîne `ressource.action` (ex. `notes.saisir`).
 * Les rôles sont volontairement peu nombreux et stables ; les permissions
 * sont granulaires pour que les gardes de l'API et la navigation du front
 * partagent exactement la même vérité.
 */

export const ROLES = [
  'superadmin',
  'admin',
  'directeur',
  'censeur',
  'surveillant',
  'secretaire',
  'enseignant',
  'comptable',
  'parent',
  'eleve',
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  superadmin: 'Super administrateur',
  admin: 'Administrateur',
  directeur: 'Directeur',
  censeur: 'Censeur',
  surveillant: 'Surveillant',
  secretaire: 'Secrétaire',
  enseignant: 'Enseignant',
  comptable: 'Comptable',
  parent: 'Parent / Tuteur',
  eleve: 'Élève',
};

export const PERMISSIONS = [
  'dashboard.lire',
  'eleves.lire',
  'eleves.ecrire',
  'classes.lire',
  'classes.ecrire',
  'matieres.lire',
  'matieres.ecrire',
  'notes.lire',
  'notes.saisir',
  'notes.verrouiller',
  'presences.lire',
  'presences.saisir',
  'emploi_du_temps.lire',
  'emploi_du_temps.ecrire',
  'finance.lire',
  'finance.encaisser',
  'finance.gerer',
  'statistiques.lire',
  'utilisateurs.lire',
  'utilisateurs.gerer',
  'etablissement.lire',
  'etablissement.gerer',
  'audit.lire',
  /** Gestion des établissements du groupe (liste, création) — superadmin uniquement. */
  'ecoles.gerer',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const TOUTES: readonly Permission[] = [...PERMISSIONS];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  superadmin: TOUTES,
  admin: TOUTES.filter((permission) => permission !== 'ecoles.gerer'),
  directeur: [
    'dashboard.lire',
    'eleves.lire',
    'eleves.ecrire',
    'classes.lire',
    'classes.ecrire',
    'matieres.lire',
    'matieres.ecrire',
    'notes.lire',
    'notes.verrouiller',
    'presences.lire',
    'emploi_du_temps.lire',
    'emploi_du_temps.ecrire',
    'finance.lire',
    'statistiques.lire',
    'utilisateurs.lire',
    'etablissement.lire',
    'etablissement.gerer',
    'audit.lire',
  ],
  censeur: [
    'dashboard.lire',
    'eleves.lire',
    'classes.lire',
    'classes.ecrire',
    'matieres.lire',
    'notes.lire',
    'notes.saisir',
    'notes.verrouiller',
    'presences.lire',
    'presences.saisir',
    'emploi_du_temps.lire',
    'statistiques.lire',
  ],
  surveillant: [
    'dashboard.lire',
    'eleves.lire',
    'classes.lire',
    'presences.lire',
    'presences.saisir',
    'emploi_du_temps.lire',
  ],
  secretaire: [
    'dashboard.lire',
    'eleves.lire',
    'eleves.ecrire',
    'classes.lire',
    'classes.ecrire',
    'matieres.lire',
    'emploi_du_temps.lire',
    'finance.lire',
  ],
  enseignant: [
    'dashboard.lire',
    'eleves.lire',
    'classes.lire',
    'matieres.lire',
    'notes.lire',
    'notes.saisir',
    'presences.lire',
    'presences.saisir',
    'emploi_du_temps.lire',
  ],
  comptable: [
    'dashboard.lire',
    'eleves.lire',
    'classes.lire',
    'finance.lire',
    'finance.encaisser',
    'finance.gerer',
    'statistiques.lire',
  ],
  // Les permissions parent / élève sont volontairement limitées : les
  // endpoints concernés devront restreindre la lecture à leurs propres
  // enfants / données (phase 3 et suivantes).
  parent: ['notes.lire', 'presences.lire', 'finance.lire'],
  eleve: ['notes.lire', 'presences.lire', 'emploi_du_temps.lire'],
};

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function permissionsDe(role: Role): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}
