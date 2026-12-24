import { useState } from 'react';
import { Download, Receipt, Wallet } from 'lucide-react';
import { ApiError, telechargerFichier } from '@/lib/api';
import { useMesFinances } from '@/lib/queries';
import {
  formatDate,
  formatDecimal,
  formatMontant,
  libelleModePaiement,
  libelleStatutEcheance,
  libelleStatutPaiement,
  libelleStatutSolde,
  libelleTypePaiement,
  nomComplet,
} from '@/lib/format';
import {
  Alert,
  Avatar,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  ProgressBar,
  Skeleton,
} from '@/components/ui';
import { TONS_ECHEANCE, TONS_SOLDE } from './statuts';

/** Situation financière des enfants d'un parent (Mon espace). */
export function MesFinancesPanel() {
  const { data, isLoading, isError, error, refetch } = useMesFinances();
  const [recuEnCours, setRecuEnCours] = useState<string | null>(null);
  const [erreurRecu, setErreurRecu] = useState<string | null>(null);

  async function telechargerRecu(paiementId: string, recuNumero: string) {
    setRecuEnCours(paiementId);
    setErreurRecu(null);
    try {
      await telechargerFichier(
        `/finance/paiements/${encodeURIComponent(paiementId)}/recu`,
        `recu-${recuNumero}.pdf`,
      );
    } catch (err) {
      setErreurRecu(err instanceof ApiError ? err.message : 'Téléchargement impossible. Réessayez.');
    } finally {
      setRecuEnCours(null);
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-56" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <Card>
        <ErrorState
          message={error instanceof ApiError ? error.message : 'Situation financière indisponible.'}
          onRetry={() => void refetch()}
        />
      </Card>
    );
  }
  if (!data.annee || data.eleves.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={Wallet}
          title="Aucune situation financière"
          description={
            !data.annee
              ? 'Aucune année scolaire active pour le moment.'
              : 'Aucun élève rattaché à ce compte n’est inscrit sur l’année en cours.'
          }
        />
      </Card>
    );
  }

  const annee = data.annee;
  return (
    <div className="space-y-4">
      {erreurRecu ? <Alert>{erreurRecu}</Alert> : null}
      {data.eleves.map((enfant) => {
        const solde = enfant.resume.solde;
        const taux = enfant.resume.montantDu > 0
          ? Math.min(100, (enfant.resume.paye / enfant.resume.montantDu) * 100)
          : 100;
        return (
          <Card key={enfant.eleveId} padded={false}>
            <div className="flex flex-wrap items-start justify-between gap-4 p-5">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar prenom={enfant.prenom} nom={enfant.nom} />
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold text-ink">{nomComplet(enfant)}</p>
                  <p className="mt-0.5 text-[12.5px] text-muted">
                    {enfant.classe?.nom ?? 'Sans classe'} · {annee.libelle} ·{' '}
                    <span className="font-mono">{enfant.matricule}</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={TONS_SOLDE[enfant.resume.statut]}>{libelleStatutSolde(enfant.resume.statut)}</Badge>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-4">
              <div className="bg-surface px-4 py-3">
                <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Net à payer</p>
                <p className="mt-1.5 font-mono text-[16px] leading-none font-semibold text-ink tabular">
                  {formatMontant(enfant.resume.montantDu, data.devise)}
                </p>
                {enfant.resume.remiseTotale > 0 ? (
                  <p className="mt-1 text-[11px] text-muted">
                    dont {formatMontant(enfant.resume.remiseTotale, data.devise)} de remises
                  </p>
                ) : null}
              </div>
              <div className="bg-surface px-4 py-3">
                <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Déjà réglé</p>
                <p className="mt-1.5 font-mono text-[16px] leading-none font-semibold text-ink tabular">
                  {formatMontant(enfant.resume.paye, data.devise)}
                </p>
                <p className="mt-1 text-[11px] text-muted">{formatDecimal(taux, 0)} % réglé</p>
              </div>
              <div className="bg-surface px-4 py-3">
                <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                  {solde < 0 ? 'Trop-perçu' : 'Reste à payer'}
                </p>
                <p
                  className={
                    solde > 0
                      ? 'mt-1.5 font-mono text-[16px] leading-none font-semibold text-red tabular'
                      : solde < 0
                        ? 'mt-1.5 font-mono text-[16px] leading-none font-semibold text-accent tabular'
                        : 'mt-1.5 font-mono text-[16px] leading-none font-semibold text-ok tabular'
                  }
                >
                  {formatMontant(Math.abs(solde), data.devise)}
                </p>
              </div>
              <div className="bg-surface px-4 py-3">
                <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Progression</p>
                <div className="mt-2.5">
                  <ProgressBar valeur={taux} label={`Part réglée pour ${nomComplet(enfant)}`} />
                </div>
                <p className="mt-1.5 text-[11px] text-muted">{formatDecimal(taux, 0)} %</p>
              </div>
            </div>

            {enfant.echeances.length > 0 ? (
              <div className="border-t border-line px-5 py-4">
                <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Échéancier</p>
                <ul className="mt-2 divide-y divide-line">
                  {enfant.echeances.map((echeance) => (
                    <li
                      key={echeance.id}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[12.5px]"
                    >
                      <span className="min-w-[110px] flex-1 font-medium text-ink">{echeance.libelle}</span>
                      <span className="w-[104px] shrink-0 text-muted">{formatDate(echeance.dateLimite)}</span>
                      <span className="font-mono text-ink-2 tabular">
                        {formatMontant(echeance.paye, data.devise)} / {formatMontant(echeance.montant, data.devise)}
                      </span>
                      <Badge tone={TONS_ECHEANCE[echeance.statut]}>
                        {libelleStatutEcheance(echeance.statut)}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {enfant.derniersPaiements.length > 0 ? (
              <div className="border-t border-line px-5 py-4">
                <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                  Derniers paiements
                </p>
                <ul className="mt-2 divide-y divide-line">
                  {enfant.derniersPaiements.map((paiement) => (
                    <li
                      key={paiement.id}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[12.5px]"
                    >
                      <span className="w-[96px] shrink-0 text-ink-2">{formatDate(paiement.datePaiement)}</span>
                      <span className="font-mono text-[11px] text-muted">{paiement.recuNumero}</span>
                      <span className="min-w-0 flex-1 truncate text-ink-2">
                        {libelleTypePaiement(paiement.type)}
                        {paiement.echeance ? ` — ${paiement.echeance.libelle}` : ''} ·{' '}
                        {libelleModePaiement(paiement.mode)}
                      </span>
                      <span
                        className={
                          paiement.statut === 'annule'
                            ? 'font-mono text-[12.5px] text-muted line-through tabular'
                            : 'font-mono text-[12.5px] font-medium text-ink tabular'
                        }
                      >
                        {formatMontant(paiement.montant, data.devise)}
                      </span>
                      {paiement.statut === 'annule' ? (
                        <Badge tone="neutral">{libelleStatutPaiement(paiement.statut)}</Badge>
                      ) : null}
                      <IconButton
                        label={`Télécharger le reçu ${paiement.recuNumero}`}
                        icon={Download}
                        disabled={recuEnCours === paiement.id || paiement.statut === 'annule'}
                        onClick={() => void telechargerRecu(paiement.id, paiement.recuNumero)}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="flex items-center gap-2 border-t border-line px-5 py-4 text-[12.5px] text-muted">
                <Receipt size={14} aria-hidden="true" />
                Aucun paiement enregistré pour l’année en cours.
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
