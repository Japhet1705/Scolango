import { Layers, Plus, UserRound } from 'lucide-react';
import { can } from '@scolango/domain';
import { useAuth } from '@/lib/auth';
import { useClasses } from '@/lib/queries';
import { formatDate, formatMontant } from '@/lib/format';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LienBouton,
  PageHeader,
  ProgressBar,
  Skeleton,
} from '@/components/ui';

export function ClassesPage() {
  const { auth } = useAuth();
  const peutCreer = auth.status === 'auth' && can(auth.user.role, 'classes.ecrire');
  const { data, isLoading, isError, refetch } = useClasses();

  const actionsEntete = peutCreer ? (
    <LienBouton to="/classes/nouvelle" icon={Plus}>
      Nouvelle classe
    </LienBouton>
  ) : undefined;

  if (isLoading) {
    return (
      <div>
        <PageHeader eyebrow="Scolarité" title="Classes" description="Chargement…" actions={actionsEntete} />
        <div className="grid gap-4 xl:grid-cols-2">
          <Skeleton className="h-[360px]" />
          <Skeleton className="h-[360px]" />
          <Skeleton className="h-[360px]" />
          <Skeleton className="h-[360px]" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div>
        <PageHeader eyebrow="Scolarité" title="Classes" actions={actionsEntete} />
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  }

  const classes = data.data;
  const totalEleves = classes.reduce((somme, c) => somme + c.effectif, 0);

  return (
    <div>
      <PageHeader
        eyebrow="Scolarité"
        title="Classes"
        description={`${classes.length} classe${classes.length > 1 ? 's' : ''} · ${totalEleves} élèves inscrits · matières, coefficients et frais de l’année active`}
        actions={actionsEntete}
      />

      {classes.length === 0 ? (
        <Card>
          <EmptyState
            icon={Layers}
            title="Aucune classe"
            description="Les classes de l’année scolaire active apparaîtront ici."
          />
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {classes.map((classe) => (
            <Card key={classe.id} padded={false}>
              <div className="border-b border-line px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-[19px] leading-tight font-semibold tracking-[-0.02em] text-ink">
                      {classe.nom}
                    </h2>
                    <p className="mt-1 text-[12.5px] text-muted">
                      {classe.niveau.cycle.libelle} · {classe.niveau.libelle}
                      {classe.serie ? ` · série ${classe.serie.code}` : ''}
                    </p>
                  </div>
                  <Badge tone="accent">
                    {classe.effectif} / {classe.capacite ?? '—'} élèves
                  </Badge>
                </div>

                <ProgressBar
                  className="mt-3"
                  valeur={classe.effectif}
                  max={classe.capacite ?? Math.max(classe.effectif, 1)}
                  label={`Remplissage de la classe ${classe.nom}`}
                />

                <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-muted">
                  <UserRound size={13} aria-hidden="true" />
                  Professeur principal :{' '}
                  <span className="font-medium text-ink-2">
                    {classe.profPrincipal
                      ? `${classe.profPrincipal.prenom} ${classe.profPrincipal.nom}`
                      : 'Non désigné'}
                  </span>
                  {classe.profPrincipal?.specialite ? ` · ${classe.profPrincipal.specialite}` : ''}
                </p>
              </div>

              <div className="grid gap-5 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_190px]">
                <div>
                  <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                    Matières & coefficients
                  </p>
                  <ul className="mt-2 divide-y divide-line">
                    {classe.matieres.map((matiere) => (
                      <li key={matiere.id} className="flex items-center gap-3 py-1.5 text-[13px]">
                        <span className="w-7 shrink-0 rounded bg-surface-2 py-0.5 text-center font-mono text-[11px] text-ink-2">
                          {matiere.coefficient}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-ink-2">{matiere.matiere.nom}</span>
                        <span className="hidden max-w-[110px] truncate text-[11.5px] text-muted md:block">
                          {matiere.enseignant ? matiere.enseignant.nom : '—'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="border-t border-line pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
                  <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Frais annuels</p>
                  {classe.frais ? (
                    <>
                      <dl className="mt-2 space-y-1.5 text-[12.5px]">
                        <div className="flex justify-between gap-2">
                          <dt className="text-muted">Inscription</dt>
                          <dd className="font-mono text-ink-2">
                            {formatMontant(classe.frais.montantInscription)}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-muted">Scolarité</dt>
                          <dd className="font-mono text-ink-2">
                            {formatMontant(classe.frais.montantScolarite)}
                          </dd>
                        </div>
                      </dl>
                      {classe.frais.echeances.length > 0 ? (
                        <ul className="mt-3 space-y-1 border-t border-line pt-2 text-[11.5px] text-muted">
                          {classe.frais.echeances.map((echeance) => (
                            <li key={echeance.id} className="flex justify-between gap-2">
                              <span>
                                {echeance.libelle} · {formatDate(echeance.dateLimite)}
                              </span>
                              <span className="font-mono text-ink-2">{formatMontant(echeance.montant)}</span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </>
                  ) : (
                    <p className="mt-2 text-[12.5px] text-muted">Non défini</p>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
