/**
 * Vie scolaire : présences, assiduité, discipline et emploi du temps.
 * Fonctions pures partagées entre l'API, les tests et (par copie de règles) le front.
 */

export const STATUTS_PRESENCE = ['present', 'absent', 'retard'] as const;
export type StatutPresence = (typeof STATUTS_PRESENCE)[number];

export const LIBELLES_STATUT_PRESENCE: Record<StatutPresence, string> = {
  present: 'Présent',
  absent: 'Absent',
  retard: 'Retard',
};

export const TYPES_EVENEMENT_DISCIPLINE = ['avertissement', 'blame', 'exclusion', 'autre'] as const;
export type TypeEvenementDiscipline = (typeof TYPES_EVENEMENT_DISCIPLINE)[number];

export const LIBELLES_TYPE_DISCIPLINE: Record<TypeEvenementDiscipline, string> = {
  avertissement: 'Avertissement',
  blame: 'Blâme',
  exclusion: 'Exclusion',
  autre: 'Autre',
};

/** Jours de classe : 1 = lundi … 6 = samedi. */
export const JOURS_SEMAINE = [1, 2, 3, 4, 5, 6] as const;

export const LIBELLES_JOUR: Record<number, string> = {
  1: 'Lundi',
  2: 'Mardi',
  3: 'Mercredi',
  4: 'Jeudi',
  5: 'Vendredi',
  6: 'Samedi',
  7: 'Dimanche',
};

export const HEURE_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function versUtc(iso: string): Date {
  const [annee, mois, jour] = iso.split('-').map(Number);
  return new Date(Date.UTC(annee ?? 0, (mois ?? 1) - 1, jour ?? 1));
}

/** Jour de semaine ISO d'une date « AAAA-MM-JJ » : 1 = lundi … 7 = dimanche. */
export function jourSemaine(iso: string): number {
  const jour = versUtc(iso).getUTCDay();
  return jour === 0 ? 7 : jour;
}

/**
 * Nombre de jours de classe (bornes incluses) entre deux dates.
 * Par défaut lundi → samedi sans jour férié ; `jours` (1 = lundi … 7 = dimanche)
 * et `feries` (dates « AAAA-MM-JJ ») permettent de suivre les paramètres de
 * l'établissement.
 */
export function nombreJoursOuvres(
  du: string,
  au: string,
  jours: readonly number[] = JOURS_SEMAINE,
  feries: readonly string[] = [],
): number {
  const debut = versUtc(du);
  const fin = versUtc(au);
  if (Number.isNaN(debut.getTime()) || Number.isNaN(fin.getTime()) || fin < debut) return 0;
  const joursClasse = new Set(jours);
  const joursFeries = new Set(feries);
  let total = 0;
  for (const curseur = new Date(debut); curseur <= fin; curseur.setUTCDate(curseur.getUTCDate() + 1)) {
    const dateIsoJour = curseur.toISOString().slice(0, 10);
    if (joursFeries.has(dateIsoJour)) continue;
    const jour = curseur.getUTCDay();
    const jourIso = jour === 0 ? 7 : jour;
    if (joursClasse.has(jourIso)) total += 1;
  }
  return total;
}

/** Taux de présence (%) : part des jours de classe sans absence, borné à [0, 100], au dixième. */
export function tauxPresence(absences: number, joursOuvres: number): number | null {
  if (joursOuvres <= 0) return null;
  const taux = ((joursOuvres - absences) / joursOuvres) * 100;
  return Math.round(Math.max(0, Math.min(100, taux)) * 10) / 10;
}

export interface EvenementPresence {
  statut: StatutPresence;
  justifie?: boolean | null;
  /** Date « AAAA-MM-JJ » (ou ISO) pour le comptage des jours distincts. */
  date?: string | null;
}

export interface CompteurAssiduite {
  absences: number;
  absencesJustifiees: number;
  absencesNonJustifiees: number;
  retards: number;
}

export const COMPTEUR_ASSIDUITE_VIDE: CompteurAssiduite = {
  absences: 0,
  absencesJustifiees: 0,
  absencesNonJustifiees: 0,
  retards: 0,
};

/** Compte absences (justifiées ou non) et retards ; les présences ne comptent pas. */
export function compterAssiduite(evenements: readonly EvenementPresence[]): CompteurAssiduite {
  let absences = 0;
  let absencesJustifiees = 0;
  let retards = 0;
  for (const evenement of evenements) {
    if (evenement.statut === 'absent') {
      absences += 1;
      if (evenement.justifie) absencesJustifiees += 1;
    } else if (evenement.statut === 'retard') {
      retards += 1;
    }
  }
  return { absences, absencesJustifiees, absencesNonJustifiees: absences - absencesJustifiees, retards };
}

/** Nombre de jours distincts avec au moins une absence (deux absences le même jour comptent une fois). */
export function joursAbsenceDistincts(evenements: readonly EvenementPresence[]): number {
  const dates = new Set<string>();
  for (const evenement of evenements) {
    if (evenement.statut === 'absent' && evenement.date) dates.add(evenement.date.slice(0, 10));
  }
  return dates.size;
}

// ─── Emploi du temps ───────────────────────────────────────────────────────

export interface CreneauHoraire {
  id?: string | null;
  jour: number;
  heureDebut: string;
  heureFin: string;
  classeId: string;
  enseignantId?: string | null;
  salle?: string | null;
}

export interface ConflitCreneau {
  type: 'classe' | 'enseignant' | 'salle';
  creneauId: string;
  jour: number;
  heureDebut: string;
  heureFin: string;
  classeId: string;
  salle: string | null;
}

function minutes(heure: string): number {
  const [h, m] = heure.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function dureeMinutes(heureDebut: string, heureFin: string): number {
  return minutes(heureFin) - minutes(heureDebut);
}

/** Deux plages [debutA, finA[ et [debutB, finB[ se chevauchent (toucher n'est pas chevaucher). */
export function plagesSeChevauchent(debutA: string, finA: string, debutB: string, finB: string): boolean {
  return minutes(debutA) < minutes(finB) && minutes(debutB) < minutes(finA);
}

const salleNormalisee = (salle?: string | null): string => (salle ?? '').trim().toLowerCase();

/**
 * Conflits d'un créneau candidat avec les créneaux existants : même jour, plages qui se
 * chevauchent, et même classe, même enseignant ou même salle (salle comparée sans casse ni espaces).
 */
export function detecterConflitsCreneaux(
  existants: readonly CreneauHoraire[],
  candidat: CreneauHoraire,
): ConflitCreneau[] {
  const conflits: ConflitCreneau[] = [];
  const salleCandidate = salleNormalisee(candidat.salle);
  for (const existant of existants) {
    if (candidat.id && existant.id === candidat.id) continue;
    if (existant.jour !== candidat.jour) continue;
    if (!plagesSeChevauchent(candidat.heureDebut, candidat.heureFin, existant.heureDebut, existant.heureFin)) {
      continue;
    }
    const base = {
      creneauId: existant.id ?? '',
      jour: existant.jour,
      heureDebut: existant.heureDebut,
      heureFin: existant.heureFin,
      classeId: existant.classeId,
      salle: existant.salle ?? null,
    };
    if (existant.classeId === candidat.classeId) conflits.push({ type: 'classe', ...base });
    if (candidat.enseignantId && existant.enseignantId === candidat.enseignantId) {
      conflits.push({ type: 'enseignant', ...base });
    }
    if (salleCandidate && salleNormalisee(existant.salle) === salleCandidate) {
      conflits.push({ type: 'salle', ...base });
    }
  }
  return conflits;
}

/** Copie triée des créneaux par jour puis heure de début et de fin. */
export function trierCreneaux<T extends { jour: number; heureDebut: string; heureFin: string }>(
  creneaux: readonly T[],
): T[] {
  return [...creneaux].sort(
    (a, b) =>
      a.jour - b.jour ||
      minutes(a.heureDebut) - minutes(b.heureDebut) ||
      minutes(a.heureFin) - minutes(b.heureFin),
  );
}
