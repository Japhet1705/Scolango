import { UserCog } from 'lucide-react';
import { ROLE_LABELS } from '@scolango/domain';
import { useUtilisateurs } from '@/lib/queries';
import { formatDateHeure, nomComplet } from '@/lib/format';
import {
  Avatar,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  Table,
  Td,
  Th,
  type Tonalite,
} from '@/components/ui';

function tonRole(role: string): Tonalite {
  if (role === 'admin' || role === 'directeur' || role === 'superadmin') return 'accent';
  if (role === 'parent' || role === 'eleve') return 'warn';
  return 'neutral';
}

export function UtilisateursPage() {
  const { data, isLoading, isError, refetch } = useUtilisateurs();

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Utilisateurs"
        description={
          data
            ? `${data.data.length} comptes · ${data.data.filter((u) => u.role === 'enseignant').length} enseignants · lecture seule (gestion des comptes en phase 2)`
            : 'Chargement des comptes…'
        }
      />

      <Card padded={false}>
        {isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-9" />
            ))}
          </div>
        ) : !data || data.data.length === 0 ? (
          <EmptyState icon={UserCog} title="Aucun utilisateur" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Utilisateur</Th>
                <Th>Rôle</Th>
                <Th className="hidden lg:table-cell">Spécialité</Th>
                <Th className="hidden md:table-cell">Téléphone</Th>
                <Th className="hidden xl:table-cell">Dernier accès</Th>
                <Th>Statut</Th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((utilisateur) => (
                <tr key={utilisateur.id} className="transition-colors hover:bg-surface-2/50">
                  <Td>
                    <div className="flex items-center gap-3">
                      <Avatar prenom={utilisateur.prenom} nom={utilisateur.nom} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{nomComplet(utilisateur)}</p>
                        <p className="truncate font-mono text-[11px] text-muted">{utilisateur.email}</p>
                      </div>
                    </div>
                  </Td>
                  <Td>
                    <Badge tone={tonRole(utilisateur.role)}>{ROLE_LABELS[utilisateur.role]}</Badge>
                  </Td>
                  <Td className="hidden lg:table-cell">
                    <span className="text-[12.5px] text-muted">{utilisateur.specialite ?? '—'}</span>
                  </Td>
                  <Td className="hidden md:table-cell">
                    <span className="font-mono text-[12px] text-muted">{utilisateur.telephone ?? '—'}</span>
                  </Td>
                  <Td className="hidden xl:table-cell">
                    <span className="font-mono text-[11.5px] text-muted">
                      {utilisateur.dernierAccesLe ? formatDateHeure(utilisateur.dernierAccesLe) : 'Jamais'}
                    </span>
                  </Td>
                  <Td>
                    <Badge tone={utilisateur.actif ? 'ok' : 'danger'}>
                      {utilisateur.actif ? 'Actif' : 'Désactivé'}
                    </Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
