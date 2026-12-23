import {
  CalendarCheck,
  CalendarRange,
  ClipboardList,
  UserRound,
  Wallet,
} from 'lucide-react';
import { PlaceholderPage } from './PlaceholderPage';

export function NotesPage() {
  return (
    <PlaceholderPage
      eyebrow="Évaluation"
      title="Notes & bulletins"
      phase="P3"
      icon={ClipboardList}
      description="La saisie des notes, le calcul des moyennes et les bulletins PDF arrivent à la phase 3."
      points={[
        'Saisie rapide par classe, matière et période, avec verrouillage après la date limite',
        'Moteur de calcul du domaine déjà testé : moyenne pondérée, rangs avec ex-aequo, mentions',
        'Bulletins PDF générés côté serveur (@react-pdf/renderer) et appréciations assistées',
      ]}
    />
  );
}

export function PresencesPage() {
  return (
    <PlaceholderPage
      eyebrow="Vie scolaire"
      title="Présences"
      phase="P4"
      icon={CalendarCheck}
      description="L’appel quotidien et le suivi des absences arrivent à la phase 4."
      points={[
        'Appel par classe et par créneau, en moins d’une minute pour une classe de 60',
        'Motifs, justificatifs et historique par élève',
        'Statistiques d’absences et de retards par classe et par période',
      ]}
    />
  );
}

export function EmploiDuTempsPage() {
  return (
    <PlaceholderPage
      eyebrow="Vie scolaire"
      title="Emploi du temps"
      phase="P4"
      icon={CalendarRange}
      description="La planification des créneaux et la détection des conflits arrivent à la phase 4."
      points={[
        'Créneaux par classe, matière, enseignant et salle',
        'Détection des conflits de classe, d’enseignant et de salle',
        'Vue par classe et vue par enseignant',
      ]}
    />
  );
}

export function FinancePage() {
  return (
    <PlaceholderPage
      eyebrow="Finance"
      title="Comptabilité"
      phase="P5"
      icon={Wallet}
      description="Les frais, encaissements et reçus PDF arrivent à la phase 5."
      points={[
        'Frais par classe, échéanciers et remises / bourses',
        'Encaissement, reçu PDF numéroté par école et journal de caisse',
        'Impayés, relances et tableau de bord du recouvrement',
      ]}
    />
  );
}

export function MonEspacePage() {
  return (
    <PlaceholderPage
      eyebrow="Espace personnel"
      title="Mon espace"
      phase="P3"
      icon={UserRound}
      description="Les notes, les absences et la situation financière de l’élève s’afficheront ici à partir de la phase 3."
      points={[
        'Consultation des notes et du bulletin de la dernière période',
        'Suivi des absences et des retards',
        'Situation du compte et paiements — lecture seule',
      ]}
      retour={false}
    />
  );
}
