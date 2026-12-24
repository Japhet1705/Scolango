import { useState } from 'react';
import { can } from '@scolango/domain';
import { useAuth } from '@/lib/auth';
import { useClasses, usePeriodes } from '@/lib/queries';
import { Card, ErrorState, PageHeader, Skeleton, cx } from '@/components/ui';
import { AppelPanel } from '@/components/vie-scolaire/AppelPanel';
import { SuiviPresencesPanel } from '@/components/vie-scolaire/SuiviPresencesPanel';
import { DisciplinePanel } from '@/components/vie-scolaire/DisciplinePanel';
import { MesPresencesPanel } from '@/components/vie-scolaire/MesPresencesPanel';

type Onglet = 'appel' | 'suivi' | 'discipline';

export function PresencesPage() {
  const { auth } = useAuth();
  const [onglet, setOnglet] = useState<Onglet>('appel');
  const peutVoirPeriodes = auth.status === 'auth' && can(auth.user.role, 'notes.lire');
  const classes = useClasses();
  const periodes = usePeriodes(peutVoirPeriodes);

  if (auth.status !== 'auth') return null;
  const { user } = auth;

  // Les comptes parent / élève consultent leurs propres absences.
  if (user.role === 'parent' || user.role === 'eleve') {
    return (
      <div>
        <PageHeader
          eyebrow="Vie scolaire"
          title="Présences"
          description="Retrouvez les absences et retards enregistrés pour l’année en cours."
        />
        <MesPresencesPanel />
      </div>
    );
  }

  const peutSaisir = can(user.role, 'presences.saisir');
  const onglets: Array<{ id: Onglet; label: string }> = [
    { id: 'appel', label: 'Appel' },
    { id: 'suivi', label: 'Suivi des absences' },
    { id: 'discipline', label: 'Discipline' },
  ];
  const actif = onglets.some((o) => o.id === onglet) ? onglet : 'appel';

  return (
    <div>
      <PageHeader
        eyebrow="Vie scolaire"
        title="Présences"
        description="Faites l’appel d’une classe en moins d’une minute, justifiez les absences, suivez l’assiduité et consignez les faits de discipline."
      />

      <div
        role="tablist"
        aria-label="Sections de la vie scolaire"
        className="mb-4 inline-flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-1"
      >
        {onglets.map((element) => (
          <button
            key={element.id}
            type="button"
            role="tab"
            aria-selected={actif === element.id}
            onClick={() => setOnglet(element.id)}
            className={cx(
              'rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors',
              actif === element.id
                ? 'bg-accent-soft text-accent'
                : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
            )}
          >
            {element.label}
          </button>
        ))}
      </div>

      {classes.isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : classes.isError ? (
        <Card>
          <ErrorState
            message="Impossible de charger les classes de l’établissement."
            onRetry={() => void classes.refetch()}
          />
        </Card>
      ) : actif === 'appel' ? (
        <AppelPanel classes={classes.data?.data ?? []} />
      ) : actif === 'suivi' ? (
        <SuiviPresencesPanel
          classes={classes.data?.data ?? []}
          periodes={periodes.data?.data ?? []}
          peutSaisir={peutSaisir}
        />
      ) : (
        <DisciplinePanel classes={classes.data?.data ?? []} user={user} peutSaisir={peutSaisir} />
      )}
    </div>
  );
}
