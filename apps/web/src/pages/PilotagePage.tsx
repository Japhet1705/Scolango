import { useState } from 'react';
import { can } from '@scolango/domain';
import { useAuth } from '@/lib/auth';
import { PageHeader, cx } from '@/components/ui';
import { StatistiquesPanel } from '@/components/pilotage/StatistiquesPanel';
import { ArchivesPanel } from '@/components/pilotage/ArchivesPanel';
import { CloturePanel } from '@/components/pilotage/CloturePanel';

type Onglet = 'statistiques' | 'archives' | 'cloture';

export function PilotagePage() {
  const { auth } = useAuth();
  const [onglet, setOnglet] = useState<Onglet>('statistiques');

  if (auth.status !== 'auth') return null;
  const { user } = auth;
  const peutCloturer = can(user.role, 'etablissement.gerer');

  const onglets: Array<{ id: Onglet; label: string }> = [
    { id: 'statistiques', label: 'Statistiques' },
    { id: 'archives', label: 'Archives' },
    ...(peutCloturer ? [{ id: 'cloture' as const, label: 'Clôture d’année' }] : []),
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Pilotage"
        title="Statistiques & clôture"
        description="Réussite par période et par classe, effectifs, recouvrement, assiduité et impayés à relancer ; réimprimez les bulletins archivés et préparez la rentrée suivante."
      />

      <div
        role="tablist"
        aria-label="Sections du pilotage"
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

      {onglet === 'statistiques' ? (
        <StatistiquesPanel />
      ) : onglet === 'archives' ? (
        <ArchivesPanel />
      ) : (
        <CloturePanel peutCloturer={peutCloturer} onNaviguer={setOnglet} />
      )}
    </div>
  );
}
