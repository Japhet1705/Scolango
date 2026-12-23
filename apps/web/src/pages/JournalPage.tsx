import { useState } from 'react';
import { ROLE_LABELS, type Role } from '@scolango/domain';
import { useJournal } from '@/lib/queries';
import { formatDateHeure, libelleAction } from '@/lib/format';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';

const TAILLE_PAGE = 20;

function tonRole(role: string | null): 'accent' | 'neutral' | 'warn' {
  if (role === 'admin' || role === 'directeur' || role === 'superadmin') return 'accent';
  if (role === 'parent' || role === 'eleve') return 'warn';
  return 'neutral';
}

export function JournalPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch, isFetching } = useJournal(page, TAILLE_PAGE);

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Journal d’audit"
        description={
          data
            ? `${data.pagination.total} entrées · connexions, imports, verrouillages et actions sensibles`
            : 'Chargement du journal…'
        }
      />

      <Card padded={false}>
        {isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Horodatage</Th>
                  <Th>Utilisateur</Th>
                  <Th>Action</Th>
                  <Th className="hidden md:table-cell">Entité</Th>
                  <Th className="hidden lg:table-cell">Adresse IP</Th>
                </tr>
              </thead>
              <tbody>
                {isLoading
                  ? Array.from({ length: 8 }).map((_, i) => (
                      <tr key={i}>
                        <Td>
                          <Skeleton className="h-3 w-28" />
                        </Td>
                        <Td>
                          <Skeleton className="h-3 w-32" />
                        </Td>
                        <Td>
                          <Skeleton className="h-3 w-40" />
                        </Td>
                        <Td className="hidden md:table-cell">
                          <Skeleton className="h-3 w-20" />
                        </Td>
                        <Td className="hidden lg:table-cell">
                          <Skeleton className="h-3 w-20" />
                        </Td>
                      </tr>
                    ))
                  : null}
              </tbody>
            </Table>

            {!isLoading && data && data.data.length === 0 ? (
              <EmptyState title="Journal vide" description="Aucune action n’a encore été enregistrée." />
            ) : null}

            {!isLoading && data && data.data.length > 0 ? (
              <Table>
                <tbody>
                  {data.data.map((entree) => (
                    <tr key={entree.id} className="transition-colors hover:bg-surface-2/50">
                      <Td>
                        <span className="font-mono text-[11.5px] whitespace-nowrap text-muted">
                          {formatDateHeure(entree.createdAt)}
                        </span>
                      </Td>
                      <Td>
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-ink">{entree.utilisateurNom}</p>
                          {entree.role ? (
                            <p className="text-[11.5px] text-muted">
                              {ROLE_LABELS[entree.role as Role] ?? entree.role}
                            </p>
                          ) : null}
                        </div>
                      </Td>
                      <Td>
                        <span className="text-[13px] text-ink-2">{libelleAction(entree.action)}</span>
                        <span className="ml-2 font-mono text-[10.5px] text-muted">{entree.action}</span>
                      </Td>
                      <Td className="hidden md:table-cell">
                        <Badge tone={tonRole(entree.role)}>{entree.entite}</Badge>
                        {entree.entiteId ? (
                          <span className="ml-2 font-mono text-[10.5px] text-muted">
                            {entree.entiteId.slice(0, 8)}…
                          </span>
                        ) : null}
                      </Td>
                      <Td className="hidden lg:table-cell">
                        <span className="font-mono text-[11.5px] text-muted">{entree.ip ?? '—'}</span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : null}

            {data ? (
              <div className="relative">
                {isFetching && !isLoading ? (
                  <span className="absolute top-3 left-5 font-mono text-[10px] tracking-wide text-muted uppercase">
                    Mise à jour…
                  </span>
                ) : null}
                <Pagination
                  page={data.pagination.page}
                  totalPages={data.pagination.totalPages}
                  total={data.pagination.total}
                  onChange={setPage}
                  unite="entrée"
                />
              </div>
            ) : null}
          </>
        )}
      </Card>
    </div>
  );
}
