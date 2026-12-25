import { useState } from 'react';
import { can } from '@scolango/domain';
import { useAuth } from '@/lib/auth';
import { useClasses } from '@/lib/queries';
import { Card, ErrorState, PageHeader, Skeleton, cx } from '@/components/ui';
import { SituationPanel } from '@/components/finance/SituationPanel';
import { PaiementsPanel } from '@/components/finance/PaiementsPanel';
import { RemisesPanel } from '@/components/finance/RemisesPanel';
import { FraisPanel } from '@/components/finance/FraisPanel';
import { EtatsPanel } from '@/components/finance/EtatsPanel';
import { MesFinancesPanel } from '@/components/finance/MesFinancesPanel';

type Onglet = 'situation' | 'paiements' | 'remises' | 'frais' | 'etats';

export function FinancePage() {
  const { auth } = useAuth();
  const [onglet, setOnglet] = useState<Onglet>('situation');
  const classes = useClasses();

  if (auth.status !== 'auth') return null;
  const { user } = auth;

  // Les comptes parent consultent la situation de leurs enfants.
  if (user.role === 'parent') {
    return (
      <div>
        <PageHeader
          eyebrow="Finance"
          title="Scolarité"
          description="Frais, échéancier, paiements et reçus de vos enfants pour l’année en cours."
        />
        <MesFinancesPanel />
      </div>
    );
  }

  const peutEncaisser = can(user.role, 'finance.encaisser');
  const peutGerer = can(user.role, 'finance.gerer');

  const onglets: Array<{ id: Onglet; label: string }> = [
    { id: 'situation', label: 'Situation des paiements' },
    { id: 'paiements', label: 'Encaissements' },
    { id: 'remises', label: 'Remises' },
    { id: 'frais', label: 'Frais & échéances' },
    { id: 'etats', label: 'États & bilans' },
  ];

  const listeClasses = classes.data?.data ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Finance"
        title="Comptabilité"
        description="Encaissez les frais de scolarité, suivez les impayés, accordez des remises et générez les reçus PDF — les montants sont calculés à partir des frais de la classe et des remises actives."
      />

      <div
        role="tablist"
        aria-label="Sections de la comptabilité"
        className="mb-4 inline-flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-1"
      >
        {onglets.map((element) => (
          <button
            key={element.id}
            type="button"
            role="tab"
            aria-selected={onglet === element.id}
            onClick={() => setOnglet(element.id)}
            className={cx(
              'rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors',
              onglet === element.id
                ? 'bg-accent-soft text-accent'
                : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
            )}
          >
            {element.label}
          </button>
        ))}
      </div>

      {onglet === 'frais' ? (
        <FraisPanel peutGerer={peutGerer} />
      ) : onglet === 'etats' ? (
        <EtatsPanel classes={listeClasses} />
      ) : classes.isLoading ? (
        <div className="space-y-4" aria-busy="true">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[122px]" />
            ))}
          </div>
          <Skeleton className="h-72" />
        </div>
      ) : classes.isError ? (
        <Card>
          <ErrorState
            message="Impossible de charger les classes de l’établissement."
            onRetry={() => void classes.refetch()}
          />
        </Card>
      ) : onglet === 'situation' ? (
        <SituationPanel classes={listeClasses} peutEncaisser={peutEncaisser} />
      ) : onglet === 'paiements' ? (
        <PaiementsPanel classes={listeClasses} peutEncaisser={peutEncaisser} />
      ) : (
        <RemisesPanel classes={listeClasses} peutGerer={peutGerer} />
      )}
    </div>
  );
}
