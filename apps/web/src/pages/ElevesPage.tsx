import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight, Plus, Search, Upload, Users } from 'lucide-react';
import { can } from '@scolango/domain';
import { useAuth } from '@/lib/auth';
import { useClasses, useEleves } from '@/lib/queries';
import { nomComplet, libelleStatutInscription } from '@/lib/format';
import {
  Avatar,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LienBouton,
  PageHeader,
  Pagination,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';

const TAILLE_PAGE = 10;

export function ElevesPage() {
  const { auth } = useAuth();
  const peutCreer = auth.status === 'auth' && can(auth.user.role, 'eleves.ecrire');
  const [page, setPage] = useState(1);
  const [recherche, setRecherche] = useState('');
  const [rechercheDifferee, setRechercheDifferee] = useState('');
  const [classeId, setClasseId] = useState('');

  useEffect(() => {
    const minuteur = setTimeout(() => {
      setRechercheDifferee(recherche.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(minuteur);
  }, [recherche]);

  const { data: classes } = useClasses();
  const { data, isLoading, isError, refetch, isFetching } = useEleves({
    page,
    pageSize: TAILLE_PAGE,
    search: rechercheDifferee || undefined,
    classeId: classeId || undefined,
  });

  const total = data?.pagination.total ?? 0;

  return (
    <div>
      <PageHeader
        eyebrow="Scolarité"
        title="Élèves"
        description={
          data
            ? rechercheDifferee
              ? `${total} élève${total > 1 ? 's' : ''} pour « ${rechercheDifferee} »`
              : `${total} élèves inscrits sur l’année active`
            : 'Chargement de la liste…'
        }
        actions={
          peutCreer ? (
            <>
              <LienBouton to="/eleves/import" variant="secondary" icon={Upload}>
                Importer
              </LienBouton>
              <LienBouton to="/eleves/nouveau" icon={Plus}>
                Nouvel élève
              </LienBouton>
            </>
          ) : undefined
        }
      />

      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
          <div className="relative w-full sm:w-72">
            <Search
              size={14}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <Input
              aria-label="Rechercher un élève"
              placeholder="Rechercher : nom, prénom, matricule"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              className="h-9 pl-8 text-[13px]"
            />
          </div>

          <div className="w-full sm:w-48">
            <Select
              aria-label="Filtrer par classe"
              value={classeId}
              onChange={(e) => {
                setClasseId(e.target.value);
                setPage(1);
              }}
              className="h-9"
            >
              <option value="">Toutes les classes</option>
              {classes?.data.map((classe) => (
                <option key={classe.id} value={classe.id}>
                  {classe.nom}
                </option>
              ))}
            </Select>
          </div>

          {isFetching && !isLoading ? (
            <span className="ml-auto font-mono text-[10.5px] tracking-wide text-muted uppercase">
              Mise à jour…
            </span>
          ) : null}
        </div>

        {isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Élève</Th>
                  <Th>Classe</Th>
                  <Th className="hidden md:table-cell">Sexe</Th>
                  <Th className="hidden lg:table-cell">Tuteur</Th>
                  <Th>Statut</Th>
                  <Th className="text-right">
                    <span className="sr-only">Ouvrir la fiche</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {isLoading
                  ? Array.from({ length: 6 }).map((_, index) => (
                      <tr key={index}>
                        <Td>
                          <div className="flex items-center gap-3">
                            <Skeleton className="h-7 w-7 rounded-full" />
                            <div className="space-y-1.5">
                              <Skeleton className="h-3 w-36" />
                              <Skeleton className="h-2.5 w-20" />
                            </div>
                          </div>
                        </Td>
                        <Td>
                          <Skeleton className="h-4 w-12" />
                        </Td>
                        <Td className="hidden md:table-cell">
                          <Skeleton className="h-3 w-10" />
                        </Td>
                        <Td className="hidden lg:table-cell">
                          <Skeleton className="h-3 w-32" />
                        </Td>
                        <Td>
                          <Skeleton className="h-4 w-12" />
                        </Td>
                        <Td />
                      </tr>
                    ))
                  : null}
              </tbody>
            </Table>

            {!isLoading && data && data.data.length === 0 ? (
              <EmptyState
                icon={Users}
                title="Aucun élève trouvé"
                description={
                  rechercheDifferee || classeId
                    ? 'Modifiez la recherche ou le filtre de classe.'
                    : 'Les élèves importés ou inscrits apparaîtront ici.'
                }
              />
            ) : null}

            {!isLoading && data && data.data.length > 0 ? (
              <Table>
                <tbody>
                  {data.data.map((eleve) => (
                    <tr key={eleve.id} className="transition-colors hover:bg-surface-2/50">
                      <Td>
                        <div className="flex items-center gap-3">
                          <Avatar prenom={eleve.prenom} nom={eleve.nom} size="sm" />
                          <div className="min-w-0">
                            <Link
                              to="/eleves/$eleveId"
                              params={{ eleveId: eleve.id }}
                              className="block truncate font-medium text-ink hover:text-accent hover:underline"
                            >
                              {nomComplet(eleve)}
                            </Link>
                            <span className="font-mono text-[11px] text-muted">{eleve.matricule}</span>
                          </div>
                        </div>
                      </Td>
                      <Td>
                        {eleve.classe ? (
                          <Badge tone="neutral">{eleve.classe.nom}</Badge>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </Td>
                      <Td className="hidden md:table-cell">
                        <span className="text-[12.5px] text-ink-2">
                          {eleve.sexe === 'F' ? 'Fille' : 'Garçon'}
                        </span>
                      </Td>
                      <Td className="hidden lg:table-cell">
                        {eleve.tuteur ? (
                          <div>
                            <p className="text-[12.5px] text-ink-2">
                              {eleve.tuteur.prenom} {eleve.tuteur.nom}{' '}
                              <span className="text-muted">· {eleve.tuteur.lien}</span>
                            </p>
                            {eleve.tuteur.telephone ? (
                              <p className="font-mono text-[11px] text-muted">{eleve.tuteur.telephone}</p>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </Td>
                      <Td>
                        {eleve.statut ? (
                          <Badge tone={eleve.statut === 'actif' ? 'ok' : 'warn'}>
                            {libelleStatutInscription(eleve.statut)}
                          </Badge>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </Td>
                      <Td className="text-right">
                        <Link
                          to="/eleves/$eleveId"
                          params={{ eleveId: eleve.id }}
                          aria-label={`Ouvrir la fiche de ${nomComplet(eleve)}`}
                          className="inline-flex text-muted hover:text-accent"
                        >
                          <ArrowUpRight size={15} aria-hidden="true" />
                        </Link>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : null}

            {data ? (
              <Pagination
                page={data.pagination.page}
                totalPages={data.pagination.totalPages}
                total={data.pagination.total}
                onChange={setPage}
                unite="élève"
              />
            ) : null}
          </>
        )}
      </Card>
    </div>
  );
}
