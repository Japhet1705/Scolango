import { Wallet } from 'lucide-react';
import { PlaceholderPage } from './PlaceholderPage';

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
