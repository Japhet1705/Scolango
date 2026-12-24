import { useState } from 'react';
import { Download, Receipt } from 'lucide-react';
import { ApiError, telechargerFichier } from '@/lib/api';
import { useDossierFinancier } from '@/lib/queries';
import {
  formatDate,
  formatMontant,
  formatNombre,
  libelleModePaiement,
  libelleStatutEcheance,
  libelleStatutInscription,
  libelleStatutPaiement,
  libelleStatutSolde,
  libelleTypePaiement,
  nomComplet,
} from '@/lib/format';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  Modal,
  Skeleton,
  Table,
  Td,
  Th,
  type Tonalite,
} from '@/components/ui';
import { TONS_ECHEANCE, TONS_SOLDE } from './statuts';

/** Dossier financier complet d'un élève : résumé, échéances, remises, paiements. */
export function DossierFinancierModal({
  eleveId,
  peutEncaisser,
  onEncaisser,
  onFermer,
}: {
  eleveId: string;
  peutEncaisser: boolean;
  onEncaisser: (eleveId: string) => void;
  onFermer: () => void;
}) {
  const dossier = useDossierFinancier(eleveId);
  const [recuEnCours, setRecuEnCours] = useState<string | null>(null);
  const [erreurRecu, setErreurRecu] = useState<string | null>(null);
  const data = dossier.data;

  async function telechargerRecu(paiementId: string, recuNumero: string) {
    setRecuEnCours(paiementId);
    setErreurRecu(null);
    try {
      await telechargerFichier(`/finance/paiements/${encodeURIComponent(paiementId)}/recu`, `recu-${recuNumero}.pdf`);
    } catch (err) {
      setErreurRecu(err instanceof ApiError ? err.message : 'Téléchargement impossible. Réessayez.');
    } finally {
      setRecuEnCours(null);
    }
  }

  const tonSolde: Tonalite = data ? TONS_SOLDE[data.resume.statut] : 'neutral';
  const remisesActives = data ? data.remises.filter((r) => r.actif).length : 0;
  const unite = data ? (data.devise === 'XOF' ? 'FCFA' : data.devise) : 'FCFA';

  return (
    <Modal
      ouvert
      onFermer={onFermer}
      large
      titre={data ? nomComplet(data.eleve) : 'Dossier financier'}
      description={
        data
          ? `${data.eleve.classe.nom} · ${data.eleve.matricule} · Année ${data.annee.libelle}`
          : 'Chargement du dossier…'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onFermer}>
            Fermer
          </Button>
          {peutEncaisser && data && data.resume.solde > 0 ? (
            <Button icon={Receipt} onClick={() => onEncaisser(eleveId)}>
              Encaisser un paiement
            </Button>
          ) : null}
        </>
      }
    >
      {dossier.isError ? (
        <ErrorState
          message={dossier.error instanceof ApiError ? dossier.error.message : 'Dossier financier indisponible.'}
          onRetry={() => void dossier.refetch()}
        />
      ) : dossier.isLoading || !data ? (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-20" />
          <Skeleton className="h-32" />
          <Skeleton className="h-24" />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar prenom={data.eleve.prenom} nom={data.eleve.nom} />
              <div className="min-w-0">
                <p className="truncate text-[14.5px] font-semibold text-ink">{nomComplet(data.eleve)}</p>
                <p className="text-[12px] text-muted">
                  Inscription : {libelleStatutInscription(data.eleve.statutInscription)} · Né(e) le{' '}
                  {formatDate(data.eleve.dateNaissance)}
                </p>
              </div>
            </div>
            <Badge tone={tonSolde}>{libelleStatutSolde(data.resume.statut)}</Badge>
          </div>

          {/* Résumé financier */}
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-5">
            <div className="bg-surface px-4 py-3">
              <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Facturé</p>
              <p className="mt-1.5 font-mono text-[14px] font-semibold text-ink tabular">
                {formatMontant(data.resume.facture, data.devise)}
              </p>
              <p className="mt-0.5 text-[11px] text-muted">
                {formatNombre(data.frais.montantInscription)} + {formatNombre(data.frais.montantScolarite)} {unite}
              </p>
            </div>
            <div className="bg-surface px-4 py-3">
              <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Remises</p>
              <p className="mt-1.5 font-mono text-[14px] font-semibold text-ink tabular">
                {formatMontant(data.resume.remiseTotale, data.devise)}
              </p>
              <p className="mt-0.5 text-[11px] text-muted">
                {remisesActives} active{remisesActives > 1 ? 's' : ''}
              </p>
            </div>
            <div className="bg-surface px-4 py-3">
              <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Net à payer</p>
              <p className="mt-1.5 font-mono text-[14px] font-semibold text-ink tabular">
                {formatMontant(data.resume.montantDu, data.devise)}
              </p>
            </div>
            <div className="bg-surface px-4 py-3">
              <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Encaissé</p>
              <p className="mt-1.5 font-mono text-[14px] font-semibold text-ink tabular">
                {formatMontant(data.resume.paye, data.devise)}
              </p>
            </div>
            <div className="bg-surface px-4 py-3">
              <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                {data.resume.solde < 0 ? 'Trop-perçu' : 'Reste à payer'}
              </p>
              <p
                className={
                  data.resume.solde > 0
                    ? 'mt-1.5 font-mono text-[14px] font-semibold text-red tabular'
                    : data.resume.solde < 0
                      ? 'mt-1.5 font-mono text-[14px] font-semibold text-accent tabular'
                      : 'mt-1.5 font-mono text-[14px] font-semibold text-ok tabular'
                }
              >
                {formatMontant(Math.abs(data.resume.solde), data.devise)}
              </p>
            </div>
          </div>

          {/* Échéances */}
          <div>
            <p className="mb-2 text-[12.5px] font-semibold text-ink">Échéancier</p>
            {data.echeances.length === 0 ? (
              <p className="rounded-md border border-line bg-paper px-3 py-3 text-[12.5px] text-muted">
                Aucune échéance n’est définie pour cette classe.
              </p>
            ) : (
              <>
                <div className="overflow-hidden rounded-md border border-line">
                  <Table>
                    <thead>
                      <tr>
                        <Th>Échéance</Th>
                        <Th>Date limite</Th>
                        <Th className="text-right">Montant</Th>
                        <Th className="text-right">Payé</Th>
                        <Th className="text-right">Reste</Th>
                        <Th>Statut</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.echeances.map((echeance) => (
                        <tr key={echeance.id}>
                          <Td className="font-medium text-ink">{echeance.libelle}</Td>
                          <Td className="whitespace-nowrap">{formatDate(echeance.dateLimite)}</Td>
                          <Td className="text-right font-mono whitespace-nowrap tabular">{formatMontant(echeance.montant, data.devise)}</Td>
                          <Td className="text-right font-mono whitespace-nowrap tabular">{formatMontant(echeance.paye, data.devise)}</Td>
                          <Td className="text-right font-mono whitespace-nowrap tabular">
                            {formatMontant(Math.max(0, echeance.montant - echeance.paye), data.devise)}
                          </Td>
                          <Td>
                            <Badge tone={TONS_ECHEANCE[echeance.statut]}>{libelleStatutEcheance(echeance.statut)}</Badge>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-snug text-muted">
                  L’échéancier porte sur la scolarité brute ; les remises s’appliquent au total facturé
                  (inscription + scolarité) et l’inscription se règle à part.
                </p>
              </>
            )}
          </div>

          {/* Remises */}
          {data.remises.length > 0 ? (
            <div>
              <p className="mb-2 text-[12.5px] font-semibold text-ink">Remises</p>
              <ul className="divide-y divide-line overflow-hidden rounded-md border border-line">
                {data.remises.map((remise) => (
                  <li key={remise.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[12.5px]">
                    <span className="font-medium text-ink">
                      {remise.type === 'pourcentage'
                        ? `${remise.valeur} %`
                        : formatMontant(remise.valeur, data.devise)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-ink-2">{remise.motif}</span>
                    <span className="text-[11.5px] text-muted">
                      {remise.autorisePar ? `par ${remise.autorisePar.prenom} ${remise.autorisePar.nom}` : '—'}
                    </span>
                    {remise.actif ? <Badge tone="ok">Active</Badge> : <Badge tone="neutral">Inactive</Badge>}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Paiements */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-[12.5px] font-semibold text-ink">Paiements</p>
              {erreurRecu ? <Alert>{erreurRecu}</Alert> : null}
            </div>
            {data.paiements.length === 0 ? (
              <EmptyState
                icon={Receipt}
                title="Aucun paiement"
                description="Aucun encaissement n’est enregistré pour cet élève sur l’année en cours."
              />
            ) : (
              <div className="overflow-hidden rounded-md border border-line">
                <Table>
                  <thead>
                    <tr>
                      <Th>Date</Th>
                      <Th>Reçu n°</Th>
                      <Th>Objet</Th>
                      <Th>Mode</Th>
                      <Th className="text-right">Montant</Th>
                      <Th>Statut</Th>
                      <Th className="text-right">Reçu PDF</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.paiements.map((paiement) => (
                      <tr key={paiement.id} className={paiement.statut === 'annule' ? 'opacity-70' : undefined}>
                        <Td className="whitespace-nowrap">{formatDate(paiement.datePaiement)}</Td>
                        <Td className="font-mono text-[11.5px] whitespace-nowrap">{paiement.recuNumero}</Td>
                        <Td>
                          <span className="text-[12.5px] text-ink-2">
                            {libelleTypePaiement(paiement.type)}
                            {paiement.echeance ? ` — ${paiement.echeance.libelle}` : ''}
                          </span>
                        </Td>
                        <Td>
                          <span className="text-[12.5px] text-ink-2">
                            {libelleModePaiement(paiement.mode)}
                            {paiement.reference ? ` · ${paiement.reference}` : ''}
                          </span>
                        </Td>
                        <Td className="text-right font-mono font-medium whitespace-nowrap tabular">
                          {formatMontant(paiement.montant, data.devise)}
                        </Td>
                        <Td>
                          {paiement.statut === 'annule' ? (
                            <Badge tone="neutral">{libelleStatutPaiement(paiement.statut)}</Badge>
                          ) : (
                            <Badge tone="ok">{libelleStatutPaiement(paiement.statut)}</Badge>
                          )}
                        </Td>
                        <Td className="text-right">
                          <IconButton
                            label={`Télécharger le reçu ${paiement.recuNumero}`}
                            icon={Download}
                            disabled={recuEnCours === paiement.id}
                            onClick={() => void telechargerRecu(paiement.id, paiement.recuNumero)}
                          />
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
