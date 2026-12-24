import {
  CalendarCheck,
  CalendarRange,
  Wallet,
} from 'lucide-react';
import { PlaceholderPage } from './PlaceholderPage';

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
