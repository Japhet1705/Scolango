import { useEffect, useState } from 'react';
import { Ban, Download, Receipt } from 'lucide-react';
import { ApiError, telechargerFichier } from '@/lib/api';
import { useAnnulerPaiement, usePaiements } from '@/lib/queries';
import {
  formatDate,
  formatMontant,
  libelleModePaiement,
  libelleStatutPaiement,
  libelleTypePaiement,
  nomComplet,
} from '@/lib/format';
import type { ClasseItem, PaiementItem } from '@/lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Modal,
  Pagination,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';

const MODES = ['Especes', 'Wave', 'OrangeMoney', 'MTN', 'Cheque', 'Virement'] as const;

/** Journal des encaissements : filtres, reçus PDF et annulation motivée. */
export function PaiementsPanel({
  classes,
  peutEncaisser,
}: {
  classes: ClasseItem[];
  peutEncaisser: boolean;
}) {
  const [page, setPage] = useState(1);
  const [classeFiltre, setClasseFiltre] = useState('');
  const [modeFiltre, setModeFiltre] = useState('');
  const [statutFiltre, setStatutFiltre] = useState('');
  const [dateDu, setDateDu] = useState('');
  const [dateAu, setDateAu] = useState('');
  const [recherche, setRecherche] = useState('');
  const [rechercheAppliquee, setRechercheAppliquee] = useState('');
  const [recuEnCours, setRecuEnCours] = useState<string | null>(null);
  const [erreurRecu, setErreurRecu] = useState<string | null>(null);
  const [aAnnuler, setAAnnuler] = useState<PaiementItem | null>(null);
  const [motif, setMotif] = useState('');
  const [erreurMotif, setErreurMotif] = useState<string | null>(null);
  const [erreurAnnulation, setErreurAnnulation] = useState<string | null>(null);
  const annuler = useAnnulerPaiement();

  useEffect(() => {
    const minuteur = setTimeout(() => {
      setRechercheAppliquee(recherche.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(minuteur);
  }, [recherche]);

  const paiements = usePaiements({
    page,
    pageSize: 20,
    classeId: classeFiltre || undefined,
    mode: modeFiltre || undefined,
    statut: statutFiltre || undefined,
    dateDu: dateDu || undefined,
    dateAu: dateAu || undefined,
    recherche: rechercheAppliquee || undefined,
  });

  const data = paiements.data;
  const devise = data?.devise ?? 'XOF';
  const lignes = data?.data ?? [];
  const filtresActifs = Boolean(classeFiltre || modeFiltre || statutFiltre || dateDu || dateAu || recherche.trim());

  function reinitialiserFiltres() {
    setClasseFiltre('');
    setModeFiltre('');
    setStatutFiltre('');
    setDateDu('');
    setDateAu('');
    setRecherche('');
    setPage(1);
  }

  function ouvrirAnnulation(paiement: PaiementItem) {
    setAAnnuler(paiement);
    setMotif('');
    setErreurMotif(null);
    setErreurAnnulation(null);
  }

  async function confirmerAnnulation() {
    if (!aAnnuler) return;
    if (motif.trim().length < 3) {
      setErreurMotif('Le motif est requis (3 caractères minimum).');
      return;
    }
    setErreurMotif(null);
    setErreurAnnulation(null);
    try {
      await annuler.mutateAsync({ id: aAnnuler.id, motif: motif.trim() });
      setAAnnuler(null);
    } catch (err) {
      setErreurAnnulation(err instanceof ApiError ? err.message : 'Annulation impossible. Réessayez.');
    }
  }

  async function telechargerRecu(paiement: PaiementItem) {
    setRecuEnCours(paiement.id);
    setErreurRecu(null);
    try {
      await telechargerFichier(
        `/finance/paiements/${encodeURIComponent(paiement.id)}/recu`,
        `recu-${paiement.recuNumero}.pdf`,
      );
    } catch (err) {
      setErreurRecu(err instanceof ApiError ? err.message : 'Téléchargement impossible. Réessayez.');
    } finally {
      setRecuEnCours(null);
    }
  }

  return (
    <div className="space-y-4">
      <Card padded={false}>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <Select
            label="Classe"
            value={classeFiltre}
            onChange={(evenement) => {
              setClasseFiltre(evenement.target.value);
              setPage(1);
            }}
          >
            <option value="">Toutes</option>
            {classes.map((classe) => (
              <option key={classe.id} value={classe.id}>
                {classe.nom}
              </option>
            ))}
          </Select>
          <Select
            label="Mode"
            value={modeFiltre}
            onChange={(evenement) => {
              setModeFiltre(evenement.target.value);
              setPage(1);
            }}
          >
            <option value="">Tous</option>
            {MODES.map((mode) => (
              <option key={mode} value={mode}>
                {libelleModePaiement(mode)}
              </option>
            ))}
          </Select>
          <Select
            label="Statut"
            value={statutFiltre}
            onChange={(evenement) => {
              setStatutFiltre(evenement.target.value);
              setPage(1);
            }}
          >
            <option value="">Tous</option>
            <option value="valide">Validés</option>
            <option value="annule">Annulés</option>
          </Select>
          <Input
            label="Du"
            type="date"
            value={dateDu}
            onChange={(evenement) => {
              setDateDu(evenement.target.value);
              setPage(1);
            }}
          />
          <Input
            label="Au"
            type="date"
            value={dateAu}
            onChange={(evenement) => {
              setDateAu(evenement.target.value);
              setPage(1);
            }}
          />
          <Input
            label="Recherche"
            type="search"
            value={recherche}
            onChange={(evenement) => setRecherche(evenement.target.value)}
            placeholder="Reçu, élève, référence…"
          />
        </div>
        {filtresActifs ? (
          <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2">
            <p className="text-[12px] text-muted">Filtres actifs — le total porte sur la sélection.</p>
            <Button variant="ghost" size="sm" icon={Receipt} onClick={reinitialiserFiltres}>
              Réinitialiser les filtres
            </Button>
          </div>
        ) : null}
      </Card>

      {data ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line bg-surface px-4 py-3 text-[12.5px]">
          <span className="text-muted">Encaissé sur la sélection</span>
          <span className="font-mono text-[14px] font-semibold text-ink tabular">
            {formatMontant(data.statistiques.encaisse, devise)}
          </span>
          <span className="text-muted">
            {data.statistiques.nbEncaisse} validé{data.statistiques.nbEncaisse > 1 ? 's' : ''} ·{' '}
            {data.statistiques.nbAnnules} annulé{data.statistiques.nbAnnules > 1 ? 's' : ''} ·{' '}
            {data.pagination.total} écriture{data.pagination.total > 1 ? 's' : ''}
          </span>
        </div>
      ) : null}

      {erreurRecu ? <Alert>{erreurRecu}</Alert> : null}

      <Card padded={false}>
        {paiements.isError ? (
          <ErrorState
            message={paiements.error instanceof ApiError ? paiements.error.message : 'Journal des encaissements indisponible.'}
            onRetry={() => void paiements.refetch()}
          />
        ) : paiements.isLoading || !data ? (
          <div className="space-y-3 p-5" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-9" />
            ))}
          </div>
        ) : lignes.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="Aucun encaissement"
            description={
              filtresActifs
                ? 'Aucun paiement ne correspond à ces filtres.'
                : 'Les paiements enregistrés cette année apparaîtront ici.'
            }
            action={
              filtresActifs ? (
                <Button variant="secondary" onClick={reinitialiserFiltres}>
                  Réinitialiser les filtres
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Reçu n°</Th>
                  <Th>Élève</Th>
                  <Th className="hidden lg:table-cell">Objet</Th>
                  <Th>Mode</Th>
                  <Th className="hidden xl:table-cell">Caissier</Th>
                  <Th className="text-right">Montant</Th>
                  <Th>Statut</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((paiement) => (
                  <tr
                    key={paiement.id}
                    className={
                      paiement.statut === 'annule'
                        ? 'bg-surface-2/30 opacity-80 transition-colors'
                        : 'transition-colors hover:bg-surface-2/40'
                    }
                  >
                    <Td className="whitespace-nowrap">{formatDate(paiement.datePaiement)}</Td>
                    <Td className="font-mono text-[11.5px] whitespace-nowrap">{paiement.recuNumero}</Td>
                    <Td>
                      <p className="font-medium text-ink">{nomComplet(paiement.eleve)}</p>
                      <p className="text-[11px] text-muted">{paiement.classe?.nom ?? '—'}</p>
                    </Td>
                    <Td className="hidden lg:table-cell">
                      <span className="text-[12.5px] text-ink-2">
                        {libelleTypePaiement(paiement.type)}
                        {paiement.echeance ? ` — ${paiement.echeance.libelle}` : ''}
                      </span>
                    </Td>
                    <Td>
                      <span className="text-[12.5px] text-ink-2">{libelleModePaiement(paiement.mode)}</span>
                      {paiement.reference ? (
                        <p className="font-mono text-[10.5px] text-muted">{paiement.reference}</p>
                      ) : null}
                    </Td>
                    <Td className="hidden xl:table-cell">
                      <span className="text-[12px] text-muted">
                        {paiement.caissier ? nomComplet(paiement.caissier) : '—'}
                      </span>
                    </Td>
                    <Td
                      className={
                        paiement.statut === 'annule'
                          ? 'text-right font-mono text-[12.5px] text-muted line-through tabular'
                          : 'text-right font-mono text-[12.5px] font-medium text-ink tabular'
                      }
                    >
                      {formatMontant(paiement.montant, devise)}
                    </Td>
                    <Td>
                      {paiement.statut === 'annule' ? (
                        <>
                          <Badge tone="neutral">{libelleStatutPaiement(paiement.statut)}</Badge>
                          {paiement.motifAnnulation ? (
                            <p className="mt-0.5 max-w-[180px] text-[11px] leading-snug text-muted">
                              {paiement.motifAnnulation}
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <Badge tone="ok">{libelleStatutPaiement(paiement.statut)}</Badge>
                      )}
                    </Td>
                    <Td className="text-right whitespace-nowrap">
                      <IconButton
                        label={`Télécharger le reçu ${paiement.recuNumero}`}
                        icon={Download}
                        disabled={recuEnCours === paiement.id}
                        onClick={() => void telechargerRecu(paiement)}
                      />
                      {peutEncaisser && paiement.statut === 'valide' ? (
                        <IconButton
                          label={`Annuler le paiement ${paiement.recuNumero}`}
                          icon={Ban}
                          onClick={() => ouvrirAnnulation(paiement)}
                        />
                      ) : null}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination
              page={data.pagination.page}
              totalPages={data.pagination.totalPages}
              total={data.pagination.total}
              onChange={setPage}
              unite="écriture"
            />
          </>
        )}
      </Card>

      <Modal
        ouvert={aAnnuler !== null}
        onFermer={() => setAAnnuler(null)}
        titre="Annuler ce paiement ?"
        description={
          aAnnuler
            ? `${aAnnuler.recuNumero} · ${nomComplet(aAnnuler.eleve)} · ${formatMontant(aAnnuler.montant, devise)}`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setAAnnuler(null)}>
              Retour
            </Button>
            <Button variant="danger" icon={Ban} loading={annuler.isPending} onClick={() => void confirmerAnnulation()}>
              Annuler le paiement
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-[13px] leading-relaxed text-ink-2">
            Le paiement reste consultable et son reçu est conservé, mais il n’est plus compté dans
            les encaissements. Le numéro de reçu n’est pas réutilisé.
          </p>
          <div className="space-y-1.5">
            <label htmlFor="motif-annulation" className="block text-[13px] font-medium text-ink-2">
              Motif de l’annulation
            </label>
            <textarea
              id="motif-annulation"
              value={motif}
              onChange={(evenement) => setMotif(evenement.target.value)}
              rows={2}
              maxLength={300}
              placeholder="Chèque rejeté, erreur de saisie…"
              aria-invalid={erreurMotif ? true : undefined}
              className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted/70 transition-colors hover:border-ink-2/60 focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
            />
            {erreurMotif ? <p className="text-[12.5px] text-red">{erreurMotif}</p> : null}
          </div>
          {erreurAnnulation ? <Alert>{erreurAnnulation}</Alert> : null}
        </div>
      </Modal>
    </div>
  );
}
