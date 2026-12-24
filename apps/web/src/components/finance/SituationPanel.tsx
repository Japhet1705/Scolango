import { useEffect, useState } from 'react';
import { CheckCircle2, Eye, Hourglass, Plus, TrendingUp, Wallet, X } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useSituationFinanciere } from '@/lib/queries';
import {
  formatDecimal,
  formatMontant,
  formatNombre,
  libelleStatutSolde,
  nomComplet,
} from '@/lib/format';
import type { ClasseItem } from '@/lib/types';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  Select,
  Skeleton,
  StatCard,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { PaiementModal } from './PaiementModal';
import { DossierFinancierModal } from './DossierFinancierModal';
import { TONS_SOLDE } from './statuts';

/** Tableau de bord des paiements : statistiques, filtres, situation par élève. */
export function SituationPanel({
  classes,
  peutEncaisser,
}: {
  classes: ClasseItem[];
  peutEncaisser: boolean;
}) {
  const [page, setPage] = useState(1);
  const [classeFiltre, setClasseFiltre] = useState('');
  const [statutFiltre, setStatutFiltre] = useState('');
  const [recherche, setRecherche] = useState('');
  const [rechercheAppliquee, setRechercheAppliquee] = useState('');
  const [encaisserPour, setEncaisserPour] = useState<string | null>(null);
  const [dossierPour, setDossierPour] = useState<string | null>(null);

  useEffect(() => {
    const minuteur = setTimeout(() => {
      setRechercheAppliquee(recherche.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(minuteur);
  }, [recherche]);

  const situation = useSituationFinanciere({
    page,
    pageSize: 20,
    classeId: classeFiltre || undefined,
    statut: statutFiltre || undefined,
    recherche: rechercheAppliquee || undefined,
  });

  const data = situation.data;
  const devise = data?.devise ?? 'XOF';
  const unite = devise === 'XOF' ? 'FCFA' : devise;
  const stats = data?.statistiques;
  const lignes = data?.data ?? [];
  const filtresActifs = Boolean(classeFiltre || statutFiltre || recherche.trim());

  function reinitialiserFiltres() {
    setClasseFiltre('');
    setStatutFiltre('');
    setRecherche('');
    setPage(1);
  }

  return (
    <div className="space-y-4">
      {situation.isError ? (
        <Card>
          <ErrorState
            message={situation.error instanceof ApiError ? situation.error.message : 'Situation financière indisponible.'}
            onRetry={() => void situation.refetch()}
          />
        </Card>
      ) : situation.isLoading || !data || !stats ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[122px]" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Net à recouvrer"
            value={formatMontant(stats.montantDuTotal, devise)}
            hint={`${formatMontant(stats.factureTotale, devise)} facturés − ${formatMontant(stats.remisesTotales, devise)} de remises`}
            icon={Wallet}
          />
          <StatCard
            label="Encaissé"
            value={formatMontant(stats.encaisse, devise)}
            hint={`${formatDecimal(stats.tauxRecouvrement, 1)} % du net à payer`}
            icon={TrendingUp}
          />
          <StatCard
            label="Reste à encaisser"
            value={formatMontant(stats.reste, devise)}
            hint={`${stats.impayes} impayé${stats.impayes > 1 ? 's' : ''} · ${stats.partiels} partiel${stats.partiels > 1 ? 's' : ''} · ${stats.tropPercus} trop-perçu${stats.tropPercus > 1 ? 's' : ''}`}
            icon={Hourglass}
          />
          <StatCard
            label="Élèves soldés"
            value={`${stats.soldes} / ${stats.effectif}`}
            hint={`${Math.round((stats.soldes / Math.max(1, stats.effectif)) * 100)} % des élèves inscrits ont tout réglé`}
            icon={CheckCircle2}
          />
        </div>
      )}

      <Card padded={false}>
        <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.4fr]">
          <Select
            label="Classe"
            value={classeFiltre}
            onChange={(evenement) => {
              setClasseFiltre(evenement.target.value);
              setPage(1);
            }}
          >
            <option value="">Toutes les classes</option>
            {classes.map((classe) => (
              <option key={classe.id} value={classe.id}>
                {classe.nom} · {classe.effectif} élève{classe.effectif > 1 ? 's' : ''}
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
            <option value="">Tous les statuts</option>
            <option value="impaye">Impayés</option>
            <option value="partiel">Partiels</option>
            <option value="solde">Soldés</option>
            <option value="trop_percu">Trop-perçus</option>
          </Select>
          <Input
            label="Recherche"
            type="search"
            value={recherche}
            onChange={(evenement) => setRecherche(evenement.target.value)}
            placeholder="Nom, prénom ou matricule…"
          />
        </div>
        {filtresActifs ? (
          <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2">
            <p className="text-[12px] text-muted">Filtres actifs — les statistiques portent sur la sélection.</p>
            <Button variant="ghost" size="sm" icon={X} onClick={reinitialiserFiltres}>
              Réinitialiser
            </Button>
          </div>
        ) : null}
      </Card>

      <Card padded={false}>
        {situation.isError ? null : situation.isLoading || !data ? (
          <div className="space-y-3 p-5" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-9" />
            ))}
          </div>
        ) : lignes.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="Aucun élève à afficher"
            description={
              filtresActifs
                ? 'Aucun élève ne correspond à ces filtres.'
                : 'Les élèves inscrits sur l’année en cours apparaîtront ici avec leur situation financière.'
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
                  <Th>Élève</Th>
                  <Th className="hidden md:table-cell">Classe</Th>
                  <Th className="hidden 2xl:table-cell text-right">Facturé ({unite})</Th>
                  <Th className="text-right">Remises ({unite})</Th>
                  <Th className="text-right">Net à payer ({unite})</Th>
                  <Th className="text-right">Encaissé ({unite})</Th>
                  <Th className="text-right">Solde ({unite})</Th>
                  <Th>Statut</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((ligne) => (
                  <tr key={ligne.eleveId} className="transition-colors hover:bg-surface-2/40">
                    <Td>
                      <div className="flex items-center gap-2.5">
                        <Avatar prenom={ligne.prenom} nom={ligne.nom} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">{nomComplet(ligne)}</p>
                          <p className="font-mono text-[10.5px] text-muted">{ligne.matricule}</p>
                        </div>
                      </div>
                    </Td>
                    <Td className="hidden md:table-cell">
                      <span className="text-[12.5px] text-ink-2">{ligne.classe?.nom ?? '—'}</span>
                    </Td>
                    <Td className="hidden 2xl:table-cell text-right font-mono text-[12.5px] whitespace-nowrap text-ink-2 tabular">
                      {formatNombre(ligne.facture)}
                    </Td>
                    <Td className="text-right font-mono text-[12.5px] whitespace-nowrap text-ink-2 tabular">
                      {ligne.remise > 0 ? `− ${formatNombre(ligne.remise)}` : '—'}
                    </Td>
                    <Td className="text-right font-mono text-[12.5px] whitespace-nowrap tabular">{formatNombre(ligne.montantDu)}</Td>
                    <Td className="text-right font-mono text-[12.5px] whitespace-nowrap tabular">{formatNombre(ligne.paye)}</Td>
                    <Td
                      className={
                        ligne.solde > 0
                          ? 'text-right font-mono text-[12.5px] font-semibold whitespace-nowrap text-red tabular'
                          : ligne.solde < 0
                            ? 'text-right font-mono text-[12.5px] font-semibold whitespace-nowrap text-accent tabular'
                            : 'text-right font-mono text-[12.5px] font-semibold whitespace-nowrap text-ok tabular'
                      }
                    >
                      {ligne.solde === 0 ? '0' : `${ligne.solde < 0 ? '+' : ''}${formatNombre(Math.abs(ligne.solde))}`}
                    </Td>
                    <Td>
                      <Badge tone={TONS_SOLDE[ligne.statut]}>{libelleStatutSolde(ligne.statut)}</Badge>
                    </Td>
                    <Td className="text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={Eye}
                          onClick={() => setDossierPour(ligne.eleveId)}
                        >
                          Dossier
                        </Button>
                        {peutEncaisser && ligne.solde > 0 ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={Plus}
                            onClick={() => setEncaisserPour(ligne.eleveId)}
                          >
                            Encaisser
                          </Button>
                        ) : null}
                      </div>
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
              unite="élève"
            />
          </>
        )}
      </Card>

      {encaisserPour ? (
        <PaiementModal key={encaisserPour} eleveId={encaisserPour} onFermer={() => setEncaisserPour(null)} />
      ) : null}

      {dossierPour ? (
        <DossierFinancierModal
          key={dossierPour}
          eleveId={dossierPour}
          peutEncaisser={peutEncaisser}
          onFermer={() => setDossierPour(null)}
          onEncaisser={(eleveId) => {
            setDossierPour(null);
            setEncaisserPour(eleveId);
          }}
        />
      ) : null}
    </div>
  );
}
