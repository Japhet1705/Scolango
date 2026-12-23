import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  CalendarDays,
  MapPin,
  Phone,
  ReceiptText,
  ShieldAlert,
  UserRound,
} from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useEleve } from '@/lib/queries';
import {
  formatDate,
  formatDecimal,
  formatMontant,
  libelleDiscipline,
  libelleModePaiement,
  libelleStatutInscription,
  libelleStatutSolde,
  nomComplet,
} from '@/lib/format';
import {
  Avatar,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  ProgressBar,
  Skeleton,
  Table,
  Td,
  Th,
  type Tonalite,
} from '@/components/ui';

const TONS_SOLDE: Record<string, Tonalite> = {
  solde: 'ok',
  partiel: 'warn',
  impaye: 'danger',
  trop_percu: 'accent',
};

function Meta({
  icone: Icone,
  label,
  valeur,
}: {
  icone: typeof CalendarDays;
  label: string;
  valeur: string;
}) {
  return (
    <div className="flex gap-2.5">
      <Icone size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">{label}</dt>
        <dd className="mt-0.5 text-[13px] leading-snug text-ink-2">{valeur}</dd>
      </div>
    </div>
  );
}

export function EleveDetailPage({ id }: { id: string }) {
  const { data, isLoading, isError, error, refetch } = useEleve(id);

  const retour = (
    <Link
      to="/eleves"
      className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
    >
      <ArrowLeft size={14} aria-hidden="true" /> Élèves
    </Link>
  );

  if (isLoading) {
    return (
      <div>
        {retour}
        <Skeleton className="mb-4 h-[168px]" />
        <div className="grid gap-4 lg:grid-cols-12">
          <Skeleton className="h-[320px] lg:col-span-8" />
          <Skeleton className="h-[320px] lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    if (error instanceof ApiError && error.status === 404) {
      return (
        <div>
          {retour}
          <Card>
            <EmptyState
              title="Élève introuvable"
              description="Ce dossier n’existe pas ou n’appartient pas à cet établissement."
            />
          </Card>
        </div>
      );
    }
    return (
      <div>
        {retour}
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  }

  const { eleve, inscriptions, tuteurs, finance, discipline, compteurs } = data;
  const inscriptionCourante = inscriptions.find((i) => i.anneeScolaire.active) ?? inscriptions[0] ?? null;
  const statut = inscriptionCourante?.statut ?? 'actif';

  return (
    <div>
      {retour}

      <PageHeader
        eyebrow="Dossier élève"
        title={nomComplet(eleve)}
        description={
          <>
            <span className="font-mono text-[12.5px]">{eleve.matricule}</span>
            {inscriptionCourante ? ` · ${inscriptionCourante.classe.nom} · ${inscriptionCourante.anneeScolaire.libelle}` : ''}
          </>
        }
      />

      <Card className="mb-4">
        <div className="flex flex-wrap items-start gap-5">
          <Avatar prenom={eleve.prenom} nom={eleve.nom} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[19px] leading-tight font-semibold tracking-[-0.02em] text-ink">
                {nomComplet(eleve)}
              </h2>
              {inscriptionCourante ? <Badge tone="accent">{inscriptionCourante.classe.nom}</Badge> : null}
              <Badge tone={statut === 'actif' ? 'ok' : 'warn'}>{libelleStatutInscription(statut)}</Badge>
              <Badge tone="neutral">{eleve.sexe === 'F' ? 'Fille' : 'Garçon'}</Badge>
            </div>
            <dl className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
              <Meta
                icone={CalendarDays}
                label="Naissance"
                valeur={`${formatDate(eleve.dateNaissance)}${eleve.lieuNaissance ? ` · ${eleve.lieuNaissance}` : ''}`}
              />
              <Meta icone={Phone} label="Téléphone" valeur={eleve.telephone ?? 'Non renseigné'} />
              <Meta icone={MapPin} label="Adresse" valeur={eleve.adresse ?? 'Non renseignée'} />
              <Meta
                icone={ReceiptText}
                label="Activité saisie"
                valeur={`${compteurs.notes} note${compteurs.notes > 1 ? 's' : ''} · ${compteurs.presences} présence${compteurs.presences > 1 ? 's' : ''}`}
              />
            </dl>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Colonne principale */}
        <div className="space-y-4 lg:col-span-8">
          <Card title="Scolarité" description="Inscriptions et parcours par année" padded={false}>
            {inscriptions.length === 0 ? (
              <EmptyState title="Aucune inscription" />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Année</Th>
                    <Th>Classe</Th>
                    <Th>Statut</Th>
                    <Th>Entrée</Th>
                    <Th>Décision</Th>
                  </tr>
                </thead>
                <tbody>
                  {inscriptions.map((inscription) => (
                    <tr key={inscription.id}>
                      <Td>
                        <span className="font-mono text-[12.5px] text-ink-2">
                          {inscription.anneeScolaire.libelle}
                        </span>
                        {inscription.anneeScolaire.active ? (
                          <Badge tone="accent" className="ml-2">
                            en cours
                          </Badge>
                        ) : null}
                      </Td>
                      <Td>
                        <span className="font-medium text-ink">{inscription.classe.nom}</span>
                        {inscription.classe.serie ? (
                          <span className="text-muted"> · série {inscription.classe.serie.code}</span>
                        ) : null}
                      </Td>
                      <Td>
                        <Badge tone={inscription.statut === 'actif' ? 'ok' : 'warn'}>
                          {libelleStatutInscription(inscription.statut)}
                        </Badge>
                      </Td>
                      <Td>
                        <span className="text-[12.5px] text-muted">{formatDate(inscription.dateEntree)}</span>
                      </Td>
                      <Td>
                        <span className="text-[12.5px] text-muted">{inscription.decisionFinAnnee ?? '—'}</span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card
            title="Paiements"
            description={finance ? `${finance.paiements.length} écriture${finance.paiements.length > 1 ? 's' : ''} sur l’année` : 'Année active'}
            padded={false}
          >
            {!finance || finance.paiements.length === 0 ? (
              <EmptyState icon={ReceiptText} title="Aucun paiement enregistré" />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Reçu</Th>
                    <Th>Date</Th>
                    <Th>Mode</Th>
                    <Th className="text-right">Montant</Th>
                  </tr>
                </thead>
                <tbody>
                  {finance.paiements.map((paiement) => (
                    <tr key={paiement.id}>
                      <Td>
                        <span className="font-mono text-[12px] text-ink-2">{paiement.recuNumero}</span>
                        {paiement.statut === 'annule' ? (
                          <Badge tone="danger" className="ml-2">
                            annulé
                          </Badge>
                        ) : null}
                      </Td>
                      <Td>
                        <span className="text-[12.5px] text-muted">{formatDate(paiement.datePaiement)}</span>
                      </Td>
                      <Td>
                        <span className="text-[12.5px] text-ink-2">{libelleModePaiement(paiement.mode)}</span>
                      </Td>
                      <Td className="text-right">
                        <span className="font-mono text-[12.5px] text-ink">{formatMontant(paiement.montant)}</span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card title="Discipline" description="Événements récents" padded={false}>
            {discipline.length === 0 ? (
              <EmptyState icon={ShieldAlert} title="Aucun événement disciplinaire" />
            ) : (
              <ul>
                {discipline.map((evenement) => (
                  <li key={evenement.id} className="border-b border-line px-5 py-3 last:border-b-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={evenement.type === 'exclusion' ? 'danger' : 'warn'}>
                        {libelleDiscipline(evenement.type)}
                      </Badge>
                      <span className="text-[12px] text-muted">{formatDate(evenement.date)}</span>
                      {evenement.dureeJours ? (
                        <span className="text-[12px] text-muted">· {evenement.dureeJours} jour(s)</span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-[13px] text-ink-2">{evenement.motif}</p>
                    {evenement.sanction ? (
                      <p className="mt-0.5 text-[12px] text-muted">Sanction : {evenement.sanction}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* Colonne latérale */}
        <div className="space-y-4 lg:col-span-4">
          <Card title="Situation financière" description="Année active, remises déduites">
            {!finance ? (
              <EmptyState title="Pas de frais définis" description="Aucun frais de scolarité n’est paramétré pour cette classe." />
            ) : (
              <>
                <div className="flex items-center justify-between gap-3">
                  <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">Statut</p>
                  <Badge tone={TONS_SOLDE[finance.statut] ?? 'neutral'}>
                    {libelleStatutSolde(finance.statut)}
                  </Badge>
                </div>

                <dl className="mt-3 space-y-2 text-[13px]">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">Inscription</dt>
                    <dd className="font-mono text-ink-2">{formatMontant(finance.montantInscription)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">Scolarité</dt>
                    <dd className="font-mono text-ink-2">{formatMontant(finance.montantScolarite)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">Remises</dt>
                    <dd className="font-mono text-ink-2">− {formatMontant(finance.remises)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2">
                    <dt className="font-medium text-ink">Net à payer</dt>
                    <dd className="font-mono font-medium text-ink">{formatMontant(finance.montantDu)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">Payé</dt>
                    <dd className="font-mono text-ok">{formatMontant(finance.paye)}</dd>
                  </div>
                </dl>

                <div className="mt-3">
                  <ProgressBar
                    valeur={finance.paye}
                    max={Math.max(finance.montantDu, 1)}
                    label="Progression du paiement"
                  />
                  <p className="mt-1.5 text-[12px] text-muted tabular">
                    {finance.montantDu > 0
                      ? `${formatDecimal(Math.min(100, (finance.paye / finance.montantDu) * 100), 0)} % réglé`
                      : 'Aucun montant dû'}
                    {finance.solde > 0 ? ` · reste ${formatMontant(finance.solde)}` : ''}
                  </p>
                </div>
              </>
            )}
          </Card>

          <Card title="Tuteurs" description={`${tuteurs.length} contact${tuteurs.length > 1 ? 's' : ''}`}>
            {tuteurs.length === 0 ? (
              <EmptyState icon={UserRound} title="Aucun tuteur renseigné" />
            ) : (
              <ul className="space-y-4">
                {tuteurs.map(({ tuteur, prioritaire }) => (
                  <li key={tuteur.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[13.5px] font-medium text-ink">
                        {tuteur.prenom} {tuteur.nom}
                      </p>
                      <Badge tone="neutral">{tuteur.lien}</Badge>
                      {prioritaire ? <Badge tone="accent">prioritaire</Badge> : null}
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-muted">
                      <Phone size={12} aria-hidden="true" />
                      <span className="font-mono">{tuteur.telephone ?? '—'}</span>
                    </p>
                    {tuteur.email ? <p className="mt-0.5 text-[12.5px] text-muted">{tuteur.email}</p> : null}
                    {tuteur.profession ? (
                      <p className="mt-0.5 text-[12px] text-muted">{tuteur.profession}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
