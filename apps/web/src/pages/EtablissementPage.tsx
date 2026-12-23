import { Building2, CalendarDays, CreditCard, Mail, MapPin, Phone } from 'lucide-react';
import { useEtablissement } from '@/lib/queries';
import { formatDate } from '@/lib/format';
import {
  Badge,
  Card,
  ErrorState,
  PageHeader,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';

function Ligne({ label, valeur }: { label: string; valeur: string }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-line py-2.5 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <dt className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">{label}</dt>
      <dd className="text-[13.5px] text-ink-2 sm:text-right">{valeur}</dd>
    </div>
  );
}

export function EtablissementPage() {
  const { data, isLoading, isError, refetch } = useEtablissement();

  if (isLoading) {
    return (
      <div>
        <PageHeader eyebrow="Administration" title="Établissement" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-[340px]" />
          <Skeleton className="h-[340px]" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div>
        <PageHeader eyebrow="Administration" title="Établissement" />
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  }

  const { ecole, annees, anneeActive } = data;
  const statutAnnee = (annee: (typeof annees)[number]) =>
    annee.active ? (
      <Badge tone="ok">Active</Badge>
    ) : annee.clotureeLe ? (
      <Badge tone="neutral">Clôturée</Badge>
    ) : (
      <Badge tone="warn">Inactive</Badge>
    );

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Établissement"
        description="Identité de l’école et années scolaires. La modification des paramètres arrive en phase 2."
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5" title="Identité de l’établissement">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-md bg-accent-soft text-accent">
              <Building2 size={19} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-ink">{ecole.nom}</p>
              <p className="font-mono text-[11.5px] text-muted">{ecole.slug}</p>
            </div>
          </div>

          <dl>
            <Ligne label="Adresse" valeur={[ecole.adresse, ecole.ville].filter(Boolean).join(', ') || '—'} />
            <Ligne label="Pays" valeur={ecole.pays} />
            <Ligne label="Devise" valeur={ecole.devise} />
            <Ligne label="Téléphone" valeur={ecole.telephone ?? '—'} />
            <Ligne label="E-mail" valeur={ecole.email ?? '—'} />
          </dl>

          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-[12px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <MapPin size={12} aria-hidden="true" /> {ecole.ville ?? '—'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Phone size={12} aria-hidden="true" /> {ecole.telephone ?? '—'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Mail size={12} aria-hidden="true" /> {ecole.email ?? '—'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CreditCard size={12} aria-hidden="true" /> Montants en {ecole.devise}
            </span>
          </div>
        </Card>

        <Card
          className="lg:col-span-7"
          title="Années scolaires"
          description={`${annees.length} année${annees.length > 1 ? 's' : ''} enregistrée${annees.length > 1 ? 's' : ''}${anneeActive ? ` · année active : ${anneeActive.libelle}` : ''}`}
          padded={false}
        >
          <Table>
            <thead>
              <tr>
                <Th>Libellé</Th>
                <Th>Début</Th>
                <Th>Fin</Th>
                <Th>Statut</Th>
              </tr>
            </thead>
            <tbody>
              {annees.map((annee) => (
                <tr key={annee.id}>
                  <Td>
                    <span className="font-mono text-[12.5px] font-medium text-ink">{annee.libelle}</span>
                  </Td>
                  <Td>
                    <span className="text-[12.5px] text-muted">{formatDate(annee.dateDebut)}</span>
                  </Td>
                  <Td>
                    <span className="text-[12.5px] text-muted">{formatDate(annee.dateFin)}</span>
                  </Td>
                  <Td>{statutAnnee(annee)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <div className="flex items-start gap-2.5 border-t border-line px-5 py-3.5 text-[12.5px] text-muted">
            <CalendarDays size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            <p>
              Paramètres à venir en phase 2 : logo, signature du directeur, cachet officiel, découpage
              trimestre / semestre, dates limites de saisie, comptes et permissions.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
