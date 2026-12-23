import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Layers, Presentation, Users, Wallet } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useDashboard } from '@/lib/queries';
import {
  formatDate,
  formatDateHeure,
  formatDecimal,
  formatMontant,
  formatNombre,
  libelleAction,
  nomComplet,
} from '@/lib/format';
import {
  Avatar,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatCard,
} from '@/components/ui';

function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Chargement du tableau de bord">
      <div className="mb-6 space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[128px]" />
        ))}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <Skeleton className="h-[330px] lg:col-span-7" />
        <Skeleton className="h-[330px] lg:col-span-5" />
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { auth } = useAuth();
  const { data, isLoading, isError, refetch } = useDashboard();

  if (isLoading) return <DashboardSkeleton />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;

  const { ecole, annee, kpis, effectifsParClasse, repartitionSexe, moyennesParPeriode } = data;
  const devise = ecole.devise;
  const prenom = auth.status === 'auth' ? auth.user.prenom : '';

  if (!annee) {
    return (
      <>
        <PageHeader eyebrow="Pilotage" title="Tableau de bord" description={ecole.nom} />
        <Card>
          <EmptyState
            title="Aucune année scolaire active"
            description="Créez et activez une année scolaire pour afficher les indicateurs de l’établissement."
          />
        </Card>
      </>
    );
  }

  const totalSexe = repartitionSexe.filles + repartitionSexe.garcons;
  const partFilles = totalSexe > 0 ? Math.round((repartitionSexe.filles / totalSexe) * 100) : 0;
  const elevesParClasse = kpis.classes > 0 ? Math.round(kpis.eleves / kpis.classes) : 0;
  const duNet = kpis.encaisse + kpis.resteAEncaisser;

  return (
    <div>
      <PageHeader
        eyebrow="Pilotage"
        title={`Bonjour ${prenom}`}
        description={
          <>
            Année scolaire <strong className="font-medium text-ink-2">{annee.libelle}</strong> · {ecole.nom}
            {ecole.ville ? `, ${ecole.ville}` : ''}
          </>
        }
        actions={
          <Badge tone="accent" className="px-2 py-1">
            {kpis.eleves} élèves inscrits
          </Badge>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Élèves inscrits"
          value={formatNombre(kpis.eleves)}
          hint={`${repartitionSexe.filles} filles · ${repartitionSexe.garcons} garçons`}
          icon={Users}
        />
        <StatCard
          label="Classes"
          value={formatNombre(kpis.classes)}
          hint={`${elevesParClasse} élèves par classe en moyenne`}
          icon={Layers}
        />
        <StatCard
          label="Enseignants"
          value={formatNombre(kpis.enseignants)}
          hint={`${kpis.matieres} matières au référentiel`}
          icon={Presentation}
        />
        <StatCard
          label="Taux de recouvrement"
          value={`${formatDecimal(kpis.tauxRecouvrement, 1)} %`}
          hint={`${formatMontant(kpis.encaisse, devise)} encaissés sur ${formatMontant(duNet, devise)}`}
          icon={Wallet}
        />
      </div>

      {data.dernieresActivites.length === 0 && kpis.eleves === 0 ? (
        <Card className="mt-4">
          <EmptyState
            title="Aucune donnée pour l’instant"
            description="Importez les élèves et les classes pour voir apparaître les indicateurs."
          />
        </Card>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <Card
          className="lg:col-span-7"
          title="Effectifs par classe"
          description="Élèves inscrits par classe sur l’année active"
        >
          <div className="h-[236px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={effectifsParClasse} margin={{ top: 8, right: 4, left: -22, bottom: 0 }} barSize={34}>
                <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="nom"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--muted)', fontSize: 12 }}
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                  tick={{ fill: 'var(--muted)', fontSize: 12 }}
                />
                <Tooltip
                  cursor={{ fill: 'var(--surface-2)' }}
                  contentStyle={{
                    background: 'var(--surface)',
                    border: '1px solid var(--line)',
                    borderRadius: 8,
                    fontSize: 12,
                    color: 'var(--ink)',
                    boxShadow: 'none',
                  }}
                  labelStyle={{ color: 'var(--ink)', fontWeight: 600 }}
                  itemStyle={{ color: 'var(--ink-2)' }}
                />
                <Bar dataKey="effectif" name="Élèves" fill="var(--accent)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-[12px] text-muted">
            {effectifsParClasse.map((c) => (
              <span key={c.classeId}>
                {c.nom} <span className="font-mono text-ink-2">{c.effectif}</span>
                {c.serie ? ` · série ${c.serie}` : ''}
              </span>
            ))}
          </div>
        </Card>

        <Card
          className="lg:col-span-5"
          title="Répartition par sexe"
          description="Sur l’ensemble des élèves inscrits"
        >
          <div className="mt-1 flex h-3 w-full overflow-hidden rounded-full bg-surface-2">
            <div className="h-full bg-accent" style={{ width: `${partFilles}%` }} />
            <div className="h-full bg-amber" style={{ width: `${100 - partFilles}%` }} />
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4">
            <div>
              <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">Filles</p>
              <p className="mt-1 text-[24px] leading-none font-semibold tracking-tight text-ink tabular">
                {repartitionSexe.filles}
              </p>
              <p className="mt-1.5 text-[12.5px] text-muted">{partFilles} % de l’effectif</p>
            </div>
            <div>
              <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">Garçons</p>
              <p className="mt-1 text-[24px] leading-none font-semibold tracking-tight text-ink tabular">
                {repartitionSexe.garcons}
              </p>
              <p className="mt-1.5 text-[12.5px] text-muted">{100 - partFilles} % de l’effectif</p>
            </div>
          </div>
          <dl className="mt-5 space-y-2 border-t border-line pt-4 text-[12.5px]">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">Total facturé</dt>
              <dd className="font-mono text-ink-2">{formatMontant(kpis.factureTotale, devise)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">Reste à encaisser</dt>
              <dd className="font-mono text-ink-2">{formatMontant(kpis.resteAEncaisser, devise)}</dd>
            </div>
          </dl>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <Card
          className="lg:col-span-5"
          title="Moyenne de l’école par période"
          description="Moyenne générale pondérée, toutes classes confondues"
        >
          <div>
            {moyennesParPeriode.map((periode) => (
              <div
                key={periode.periodeId}
                className="border-b border-line py-3 last:border-b-0 last:pb-0 first:pt-0"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[13.5px] font-medium text-ink">{periode.nom}</p>
                  <p className="font-mono text-[14px] font-medium text-ink tabular">
                    {periode.moyenne !== null ? `${formatDecimal(periode.moyenne)} / 20` : '—'}
                  </p>
                </div>
                <div className="mt-2 h-1.5 w-full rounded-full bg-surface-2">
                  <div
                    className="h-1.5 rounded-full bg-accent"
                    style={{ width: periode.moyenne !== null ? `${Math.min(100, (periode.moyenne / 20) * 100)}%` : '0%' }}
                  />
                </div>
                <p className="mt-1.5 text-[12px] text-muted">
                  {periode.moyenne !== null
                    ? `${periode.effectif} élèves évalués`
                    : 'Pas encore de notes saisies'}
                </p>
              </div>
            ))}
          </div>
        </Card>

        <Card
          className="lg:col-span-7"
          title="Dernières inscriptions"
          description="Les cinq derniers élèves inscrits sur l’année"
          padded={false}
        >
          {data.dernieresInscriptions.length === 0 ? (
            <EmptyState title="Aucune inscription" description="Les inscriptions apparaîtront ici." />
          ) : (
            <ul>
              {data.dernieresInscriptions.map((inscription) => (
                <li
                  key={inscription.id}
                  className="flex items-center gap-3 border-b border-line px-5 py-2.5 last:border-b-0"
                >
                  <Avatar prenom={inscription.eleve.prenom} nom={inscription.eleve.nom} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-ink">
                      {nomComplet(inscription.eleve)}
                    </p>
                    <p className="font-mono text-[11px] text-muted">{inscription.eleve.matricule}</p>
                  </div>
                  <Badge tone="neutral">{inscription.classe.nom}</Badge>
                  <span className="hidden w-24 text-right text-[12px] text-muted sm:block">
                    {formatDate(inscription.dateEntree)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-4">
        <Card
          title="Dernières activités"
          description="Journal d’audit — connexions, imports, verrouillages"
          padded={false}
        >
          {data.dernieresActivites.length === 0 ? (
            <EmptyState title="Journal vide" description="Les actions sensibles seront tracées ici." />
          ) : (
            <ul>
              {data.dernieresActivites.map((activite) => (
                <li
                  key={activite.id}
                  className="grid gap-x-3 gap-y-0.5 border-b border-line px-5 py-2.5 last:border-b-0 sm:grid-cols-[150px_minmax(0,1fr)_auto] sm:items-center"
                >
                  <span className="font-mono text-[11px] text-muted">{formatDateHeure(activite.createdAt)}</span>
                  <span className="text-[13px] text-ink-2">
                    <span className="font-medium text-ink">{libelleAction(activite.action)}</span>
                    {' · '}
                    {activite.utilisateurNom}
                  </span>
                  <span className="font-mono text-[10.5px] text-muted">{activite.entite}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
