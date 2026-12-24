import { CalendarCheck } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useMesPresences } from '@/lib/queries';
import { formatDate, formatDecimal, libelleStatutPresence, nomComplet } from '@/lib/format';
import {
  Avatar,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  type Tonalite,
} from '@/components/ui';

function tonTaux(taux: number | null): Tonalite {
  if (taux === null) return 'neutral';
  if (taux >= 95) return 'ok';
  if (taux >= 85) return 'warn';
  return 'danger';
}

/** Assiduité des enfants (parent) ou de l'élève connecté, pour l'année en cours. */
export function MesPresencesPanel() {
  const { data, isLoading, isError, error, refetch } = useMesPresences();

  if (isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-52" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <Card>
        <ErrorState
          message={error instanceof ApiError ? error.message : 'Assiduité indisponible.'}
          onRetry={() => void refetch()}
        />
      </Card>
    );
  }
  if (!data.annee || data.eleves.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={CalendarCheck}
          title="Aucune donnée d’assiduité"
          description={
            !data.annee
              ? 'Aucune année scolaire active pour le moment.'
              : 'Aucun élève rattaché à ce compte pour l’année en cours.'
          }
        />
      </Card>
    );
  }

  const annee = data.annee;
  return (
    <div className="space-y-4">
      {data.eleves.map((eleve) => (
        <Card key={eleve.id} padded={false}>
          <div className="flex flex-wrap items-start justify-between gap-4 p-5">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar prenom={eleve.prenom} nom={eleve.nom} />
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-ink">{nomComplet(eleve)}</p>
                <p className="mt-0.5 text-[12.5px] text-muted">
                  {eleve.classe?.nom ?? 'Sans classe'} · {annee?.libelle} ·{' '}
                  <span className="font-mono">{eleve.matricule}</span>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <div>
                <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                  Taux de présence
                </p>
                <p className="mt-1">
                  <Badge tone={tonTaux(eleve.tauxPresence)} className="font-mono text-[12px] tabular">
                    {eleve.tauxPresence === null ? '—' : `${formatDecimal(eleve.tauxPresence, 1)} %`}
                  </Badge>
                </p>
              </div>
              <div>
                <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                  Jours de classe
                </p>
                <p className="mt-1 text-[13px] font-medium text-ink tabular">{eleve.joursOuvres}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-4">
            <div className="bg-surface px-4 py-3">
              <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Absences</p>
              <p className="mt-1.5 text-[18px] leading-none font-semibold text-ink tabular">
                {eleve.absences}
              </p>
            </div>
            <div className="bg-surface px-4 py-3">
              <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Justifiées</p>
              <p className="mt-1.5 text-[18px] leading-none font-semibold text-ink tabular">
                {eleve.absencesJustifiees}
              </p>
            </div>
            <div className="bg-surface px-4 py-3">
              <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                Non justifiées
              </p>
              <p className="mt-1.5 text-[18px] leading-none font-semibold text-ink tabular">
                {eleve.absencesNonJustifiees}
              </p>
            </div>
            <div className="bg-surface px-4 py-3">
              <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Retards</p>
              <p className="mt-1.5 text-[18px] leading-none font-semibold text-ink tabular">
                {eleve.retards}
              </p>
            </div>
          </div>

          {eleve.dernieres.length > 0 ? (
            <div className="border-t border-line px-5 py-4">
              <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                Dernières absences et retards
              </p>
              <ul className="mt-2 divide-y divide-line">
                {eleve.dernieres.map((evenement, index) => (
                  <li
                    key={`${evenement.date}-${index}`}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[12.5px]"
                  >
                    <span className="w-[96px] shrink-0 text-ink-2">{formatDate(evenement.date)}</span>
                    <Badge tone={evenement.statut === 'absent' ? 'danger' : 'warn'}>
                      {libelleStatutPresence(evenement.statut)}
                    </Badge>
                    <span className="text-ink-2">{evenement.motif ?? 'Sans motif'}</span>
                    {evenement.justifie ? (
                      <Badge tone="ok">Justifié</Badge>
                    ) : (
                      <Badge tone="neutral">Non justifié</Badge>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="border-t border-line px-5 py-4 text-[12.5px] text-muted">
              Aucune absence ni retard enregistré pour l’année en cours.
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}
