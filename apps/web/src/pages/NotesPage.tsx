import { useState } from 'react';
import { can } from '@scolango/domain';
import { useAuth } from '@/lib/auth';
import { useClasses, usePeriodes } from '@/lib/queries';
import { Card, ErrorState, PageHeader, Skeleton, cx } from '@/components/ui';
import { SaisieNotesPanel } from '@/components/evaluation/SaisieNotesPanel';
import { BulletinsPanel } from '@/components/evaluation/BulletinsPanel';
import { PeriodesPanel } from '@/components/evaluation/PeriodesPanel';
import { MesBulletinsPanel } from '@/components/evaluation/MesBulletinsPanel';

type Onglet = 'saisie' | 'bulletins' | 'periodes';

export function NotesPage() {
  const { auth } = useAuth();
  const [onglet, setOnglet] = useState<Onglet>('saisie');
  const classes = useClasses();
  const periodes = usePeriodes();

  if (auth.status !== 'auth') return null;
  const { user } = auth;

  // Les comptes parent / élève n'ont pas accès à la saisie : ils consultent leurs bulletins.
  if (!can(user.role, 'notes.saisir') && !can(user.role, 'notes.verrouiller')) {
    return (
      <div>
        <PageHeader
          eyebrow="Évaluation"
          title="Notes & bulletins"
          description="Consultez les bulletins scolaires, période par période, et téléchargez-les en PDF."
        />
        <MesBulletinsPanel />
      </div>
    );
  }

  const peutGererPeriodes = can(user.role, 'notes.verrouiller');
  const onglets: Array<{ id: Onglet; label: string; visible: boolean }> = [
    { id: 'saisie', label: 'Saisie des notes', visible: true },
    { id: 'bulletins', label: 'Bulletins & classement', visible: true },
    { id: 'periodes', label: 'Périodes', visible: peutGererPeriodes },
  ];
  const visibles = onglets.filter((o) => o.visible);
  const actif = visibles.some((o) => o.id === onglet) ? onglet : (visibles[0]?.id ?? 'saisie');

  const listesChargees = !classes.isLoading && !periodes.isLoading;
  const listesEnErreur = classes.isError || periodes.isError;

  return (
    <div>
      <PageHeader
        eyebrow="Évaluation"
        title="Notes & bulletins"
        description="Saisissez les notes par classe, matière et période, verrouillez les périodes puis éditez les bulletins et le classement."
      />

      <div
        role="tablist"
        aria-label="Sections de l’évaluation"
        className="mb-4 inline-flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-1"
      >
        {visibles.map((element) => (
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

      {actif === 'periodes' ? (
        <PeriodesPanel
          periodes={periodes.data?.data ?? []}
          chargement={periodes.isLoading}
          erreur={periodes.isError}
          onRecharger={() => void periodes.refetch()}
        />
      ) : !listesChargees ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : listesEnErreur ? (
        <Card>
          <ErrorState
            message="Impossible de charger les classes ou les périodes de l’année."
            onRetry={() => {
              void classes.refetch();
              void periodes.refetch();
            }}
          />
        </Card>
      ) : actif === 'saisie' ? (
        <SaisieNotesPanel
          classes={classes.data?.data ?? []}
          periodes={periodes.data?.data ?? []}
          user={user}
        />
      ) : (
        <BulletinsPanel
          classes={classes.data?.data ?? []}
          periodes={periodes.data?.data ?? []}
          user={user}
        />
      )}
    </div>
  );
}
