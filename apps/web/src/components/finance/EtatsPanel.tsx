import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Download,
  Landmark,
  Printer,
  ReceiptText,
  Users,
  Wallet,
} from 'lucide-react';
import { LIBELLES_MODE_PAIEMENT, LIBELLES_TYPE_PAIEMENT } from '@scolango/domain';
import {
  useBilanParCycle,
  useCaisse,
  useEtatInscriptions,
  useSousSeuil,
} from '@/lib/queries';
import type { ClasseItem } from '@/lib/types';
import { telechargerCsv } from '@/lib/csv';
import { dateLocaleIso, formatMontant, formatNombre } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  ProgressBar,
  Select,
  Skeleton,
  StatCard,
  Table,
  Td,
  Th,
} from '@/components/ui';

const libelleMode = (mode: string): string =>
  (LIBELLES_MODE_PAIEMENT as Record<string, string>)[mode] ?? mode;
const libelleType = (type: string): string =>
  (LIBELLES_TYPE_PAIEMENT as Record<string, string>)[type] ?? type;
const formatTaux = (taux: number | null): string => (taux === null ? '—' : `${formatNombre(taux)} %`);

function BoutonExport({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Button variant="ghost" size="sm" icon={Download} onClick={onClick} disabled={disabled}>
      Export CSV
    </Button>
  );
}

// ─── 1. Seuil de recouvrement ───────────────────────────────────────────────

function SousSeuilCard({ classes }: { classes: ClasseItem[] }) {
  const [cycleId, setCycleId] = useState('');
  const [classeId, setClasseId] = useState('');
  const [mode, setMode] = useState<'pourcentage' | 'montant'>('pourcentage');
  const [seuil, setSeuil] = useState('50');

  const cycles = useMemo(() => {
    const uniques = new Map<string, { id: string; libelle: string }>();
    for (const classe of classes) {
      if (!uniques.has(classe.niveau.cycle.id)) {
        uniques.set(classe.niveau.cycle.id, { id: classe.niveau.cycle.id, libelle: classe.niveau.cycle.libelle });
      }
    }
    return [...uniques.values()].sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr'));
  }, [classes]);

  const classesDuCycle = useMemo(
    () => (cycleId ? classes.filter((c) => c.niveau.cycle.id === cycleId) : classes),
    [classes, cycleId],
  );

  const seuilNombre = Number(seuil.replace(',', '.'));
  const seuilValide = Number.isFinite(seuilNombre) && seuilNombre >= 0;
  const seuilApplique = seuilValide ? seuilNombre : mode === 'pourcentage' ? 50 : 0;

  const requete = useSousSeuil({
    mode,
    seuil: seuilApplique,
    cycleId: cycleId || undefined,
    classeId: classeId || undefined,
  });
  const donnees = requete.data;
  const devise = donnees?.devise ?? 'FCFA';

  const exporter = () => {
    if (!donnees) return;
    telechargerCsv(
      `eleves-sous-seuil-${donnees.mode}-${donnees.seuil}.csv`,
      ['Matricule', 'Nom', 'Prénom', 'Classe', 'Cycle', 'Net à payer', 'Payé', 'Reste', '% payé', 'Tuteur', 'Téléphone'],
      donnees.data.map((l) => [
        l.matricule,
        l.nom,
        l.prenom,
        l.classe.nom,
        l.cycle?.libelle ?? '',
        l.montantDu,
        l.paye,
        l.reste,
        l.pourcentage,
        l.tuteur ? `${l.tuteur.prenom} ${l.tuteur.nom}` : '',
        l.tuteur?.telephone ?? '',
      ]),
    );
  };

  return (
    <Card
      title="Seuil de recouvrement — élèves n'ayant pas atteint un montant"
      description="Liste des élèves dont le payé est inférieur à un pourcentage du net à payer ou à un montant donné, avec le contact du tuteur pour la relance."
      actions={<BoutonExport onClick={exporter} disabled={!donnees || donnees.data.length === 0} />}
      padded={false}
    >
      <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
        <div className="w-44">
          <Select label="Cycle" value={cycleId} onChange={(e) => { setCycleId(e.target.value); setClasseId(''); }}>
            <option value="">Tous les cycles</option>
            {cycles.map((cycle) => (
              <option key={cycle.id} value={cycle.id}>{cycle.libelle}</option>
            ))}
          </Select>
        </div>
        <div className="w-44">
          <Select label="Classe" value={classeId} onChange={(e) => setClasseId(e.target.value)}>
            <option value="">Toutes les classes</option>
            {classesDuCycle.map((classe) => (
              <option key={classe.id} value={classe.id}>{classe.nom}</option>
            ))}
          </Select>
        </div>
        <div className="w-56">
          <Select label="Critère" value={mode} onChange={(e) => {
            const suivant = e.target.value as 'pourcentage' | 'montant';
            setMode(suivant);
            setSeuil(suivant === 'pourcentage' ? '50' : '0');
          }}>
            <option value="pourcentage">Pourcentage du net à payer</option>
            <option value="montant">Montant payé</option>
          </Select>
        </div>
        <div className="w-36">
          <Input
            label={mode === 'pourcentage' ? 'Seuil (%)' : `Seuil (${devise})`}
            type="number"
            min={0}
            step={mode === 'pourcentage' ? 1 : 1000}
            value={seuil}
            onChange={(e) => setSeuil(e.target.value)}
          />
        </div>
        {donnees ? (
          <p className="ml-auto pb-2 text-[12.5px] text-ink-2">
            <span className="font-semibold text-ink">{formatNombre(donnees.nbSousSeuil)}</span>{' '}
            élève(s) sous le seuil sur {formatNombre(donnees.effectif)} · reste dû{' '}
            <span className="font-semibold text-ink">{formatMontant(donnees.resteTotal, devise)}</span>
          </p>
        ) : null}
      </div>

      {requete.isLoading ? (
        <div className="space-y-2 p-5" aria-busy="true">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-9" />)}
        </div>
      ) : requete.isError ? (
        <ErrorState message="Impossible de charger les élèves sous le seuil." onRetry={() => void requete.refetch()} />
      ) : !donnees || donnees.data.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Aucun élève sous ce seuil"
          description="Aucun élève actif ne remplit le critère avec les filtres choisis."
        />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Élève</Th>
              <Th>Classe</Th>
              <Th className="text-right">Net à payer</Th>
              <Th className="text-right">Payé</Th>
              <Th className="text-right">Reste</Th>
              <Th>Progression</Th>
              <Th>Tuteur</Th>
            </tr>
          </thead>
          <tbody>
            {donnees.data.map((ligne) => (
              <tr key={ligne.eleveId}>
                <Td>
                  <p className="font-medium text-ink">{ligne.nom} {ligne.prenom}</p>
                  <p className="font-mono text-[11px] text-muted">{ligne.matricule}</p>
                </Td>
                <Td>
                  <span className="text-ink-2">{ligne.classe.nom}</span>
                  {ligne.cycle ? <p className="text-[11px] text-muted">{ligne.cycle.libelle}</p> : null}
                </Td>
                <Td className="text-right tabular">{formatMontant(ligne.montantDu, devise)}</Td>
                <Td className="text-right tabular">{formatMontant(ligne.paye, devise)}</Td>
                <Td className="text-right tabular font-medium text-ink">{formatMontant(ligne.reste, devise)}</Td>
                <Td className="min-w-[120px]">
                  <div className="flex items-center gap-2">
                    <ProgressBar valeur={ligne.pourcentage} className="w-20" label={`${ligne.pourcentage} % payé`} />
                    <span className="tabular text-[12px] text-ink-2">{formatNombre(ligne.pourcentage)} %</span>
                  </div>
                </Td>
                <Td>
                  {ligne.tuteur ? (
                    <>
                      <p className="text-[12.5px] text-ink-2">{ligne.tuteur.prenom} {ligne.tuteur.nom}</p>
                      <p className="font-mono text-[11px] text-muted">{ligne.tuteur.telephone ?? '—'}</p>
                    </>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

// ─── 2. État des frais d'inscription ────────────────────────────────────────

function InscriptionsCard() {
  const requete = useEtatInscriptions();
  const donnees = requete.data;
  const devise = donnees?.devise ?? 'FCFA';

  const exporter = () => {
    if (!donnees) return;
    telechargerCsv(
      `etat-frais-inscription-${donnees.annee.libelle.replace(/\s+/g, '-')}.csv`,
      ['Classe', 'Cycle', 'Effectif', 'Inscription due', 'Encaissée', 'Reste', 'Taux (%)'],
      [
        ...donnees.classes.map((c) => [
          c.classe,
          c.cycle?.libelle ?? '',
          c.effectif,
          c.du,
          c.encaisse,
          c.reste,
          c.taux ?? '',
        ]),
        ['TOTAL', '', donnees.total.effectif, donnees.total.du, donnees.total.encaisse, donnees.total.reste, donnees.total.taux ?? ''],
      ],
    );
  };

  return (
    <Card
      title="État des frais d'inscription"
      description="Montant des frais d'inscription dû par classe, encaissé (paiements de type inscription) et reste à recouvrer — hors remises."
      actions={<BoutonExport onClick={exporter} disabled={!donnees || donnees.classes.length === 0} />}
      padded={false}
    >
      {requete.isLoading ? (
        <div className="space-y-2 p-5" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-9" />)}</div>
      ) : requete.isError ? (
        <ErrorState message="Impossible de charger l'état des inscriptions." onRetry={() => void requete.refetch()} />
      ) : !donnees || donnees.classes.length === 0 ? (
        <EmptyState icon={ReceiptText} title="Aucune inscription active" description="Aucun élève actif pour l'année en cours." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Classe</Th>
              <Th className="text-right">Effectif</Th>
              <Th className="text-right">Inscription due</Th>
              <Th className="text-right">Encaissée</Th>
              <Th className="text-right">Reste</Th>
              <Th>Recouvrement</Th>
            </tr>
          </thead>
          <tbody>
            {donnees.classes.map((classe) => (
              <tr key={classe.classeId}>
                <Td>
                  <span className="font-medium text-ink">{classe.classe}</span>
                  {classe.cycle ? <p className="text-[11px] text-muted">{classe.cycle.libelle}</p> : null}
                </Td>
                <Td className="text-right tabular">{formatNombre(classe.effectif)}</Td>
                <Td className="text-right tabular">{formatMontant(classe.du, devise)}</Td>
                <Td className="text-right tabular">{formatMontant(classe.encaisse, devise)}</Td>
                <Td className="text-right tabular font-medium text-ink">{formatMontant(classe.reste, devise)}</Td>
                <Td className="min-w-[140px]">
                  <div className="flex items-center gap-2">
                    <ProgressBar valeur={classe.taux ?? 0} className="w-20" label={`Taux ${classe.taux ?? 0} %`} />
                    <span className="tabular text-[12px] text-ink-2">{formatTaux(classe.taux)}</span>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-surface-2/60 font-semibold">
              <Td>Total établissement</Td>
              <Td className="text-right tabular">{formatNombre(donnees.total.effectif)}</Td>
              <Td className="text-right tabular">{formatMontant(donnees.total.du, devise)}</Td>
              <Td className="text-right tabular">{formatMontant(donnees.total.encaisse, devise)}</Td>
              <Td className="text-right tabular">{formatMontant(donnees.total.reste, devise)}</Td>
              <Td className="tabular">{formatTaux(donnees.total.taux)}</Td>
            </tr>
          </tfoot>
        </Table>
      )}
    </Card>
  );
}

// ─── 3. Bilan des écolages par cycle ────────────────────────────────────────

function BilanCard() {
  const requete = useBilanParCycle();
  const donnees = requete.data;
  const devise = donnees?.devise ?? 'FCFA';

  const exporter = () => {
    if (!donnees) return;
    const lignes: Array<Array<string | number>> = [];
    for (const cycle of donnees.cycles) {
      lignes.push(['Cycle : ' + cycle.libelle, '', '', '', cycle.facture, cycle.remise, cycle.montantDu, cycle.encaisse, cycle.reste, cycle.taux ?? '']);
      for (const niveau of cycle.niveaux) {
        lignes.push(['  Niveau : ' + niveau.libelle, '', '', '', niveau.facture, niveau.remise, niveau.montantDu, niveau.encaisse, niveau.reste, niveau.taux ?? '']);
        for (const classe of niveau.classes) {
          lignes.push(['    ' + classe.nom, '', '', classe.effectif, classe.facture, classe.remise, classe.montantDu, classe.encaisse, classe.reste, classe.taux ?? '']);
        }
      }
    }
    telechargerCsv(
      `bilan-ecolages-${donnees.annee.libelle.replace(/\s+/g, '-')}.csv`,
      ['Cycle / Niveau / Classe', '', '', 'Effectif', 'Facturé', 'Remises', 'Net à payer', 'Encaissé', 'Reste', 'Taux (%)'],
      [
        ...lignes,
        ['TOTAL', '', '', donnees.total.effectif, donnees.total.facture, donnees.total.remise, donnees.total.montantDu, donnees.total.encaisse, donnees.total.reste, donnees.total.taux ?? ''],
      ],
    );
  };

  return (
    <Card
      title="Bilan des écolages par cycle"
      description="Facturé, remises, net à payer, encaissé et reste par cycle, par niveau puis par classe."
      actions={<BoutonExport onClick={exporter} disabled={!donnees || donnees.cycles.length === 0} />}
      padded={false}
    >
      {requete.isLoading ? (
        <div className="space-y-2 p-5" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-9" />)}</div>
      ) : requete.isError ? (
        <ErrorState message="Impossible de charger le bilan des écolages." onRetry={() => void requete.refetch()} />
      ) : !donnees || donnees.cycles.length === 0 ? (
        <EmptyState icon={Landmark} title="Aucun écolage à présenter" description="Aucun élève actif pour l'année en cours." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Cycle / Niveau / Classe</Th>
              <Th className="text-right">Effectif</Th>
              <Th className="text-right">Facturé</Th>
              <Th className="text-right">Remises</Th>
              <Th className="text-right">Net à payer</Th>
              <Th className="text-right">Encaissé</Th>
              <Th className="text-right">Reste</Th>
              <Th>Taux</Th>
            </tr>
          </thead>
          <tbody>
            {donnees.cycles.map((cycle) => (
              [
                <tr key={cycle.cycleId} className="bg-surface-2/50 font-semibold">
                  <Td>{cycle.libelle}</Td>
                  <Td />
                  <Td className="text-right tabular">{formatMontant(cycle.facture, devise)}</Td>
                  <Td className="text-right tabular">{formatMontant(cycle.remise, devise)}</Td>
                  <Td className="text-right tabular">{formatMontant(cycle.montantDu, devise)}</Td>
                  <Td className="text-right tabular">{formatMontant(cycle.encaisse, devise)}</Td>
                  <Td className="text-right tabular">{formatMontant(cycle.reste, devise)}</Td>
                  <Td className="tabular">{formatTaux(cycle.taux)}</Td>
                </tr>,
                ...cycle.niveaux.flatMap((niveau) => [
                  <tr key={niveau.niveauId} className="font-medium">
                    <Td className="pl-5">{niveau.libelle}</Td>
                    <Td />
                    <Td className="text-right tabular">{formatMontant(niveau.facture, devise)}</Td>
                    <Td className="text-right tabular">{formatMontant(niveau.remise, devise)}</Td>
                    <Td className="text-right tabular">{formatMontant(niveau.montantDu, devise)}</Td>
                    <Td className="text-right tabular">{formatMontant(niveau.encaisse, devise)}</Td>
                    <Td className="text-right tabular">{formatMontant(niveau.reste, devise)}</Td>
                    <Td className="tabular">{formatTaux(niveau.taux)}</Td>
                  </tr>,
                  ...niveau.classes.map((classe) => (
                    <tr key={classe.classeId}>
                      <Td className="pl-9 text-ink-2">{classe.nom}</Td>
                      <Td className="text-right tabular">{formatNombre(classe.effectif)}</Td>
                      <Td className="text-right tabular">{formatMontant(classe.facture, devise)}</Td>
                      <Td className="text-right tabular">{formatMontant(classe.remise, devise)}</Td>
                      <Td className="text-right tabular">{formatMontant(classe.montantDu, devise)}</Td>
                      <Td className="text-right tabular">{formatMontant(classe.encaisse, devise)}</Td>
                      <Td className="text-right tabular">{formatMontant(classe.reste, devise)}</Td>
                      <Td className="tabular">{formatTaux(classe.taux)}</Td>
                    </tr>
                  )),
                ]),
              ]
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-surface-2/60 font-semibold">
              <Td>Total établissement</Td>
              <Td className="text-right tabular">{formatNombre(donnees.total.effectif)}</Td>
              <Td className="text-right tabular">{formatMontant(donnees.total.facture, devise)}</Td>
              <Td className="text-right tabular">{formatMontant(donnees.total.remise, devise)}</Td>
              <Td className="text-right tabular">{formatMontant(donnees.total.montantDu, devise)}</Td>
              <Td className="text-right tabular">{formatMontant(donnees.total.encaisse, devise)}</Td>
              <Td className="text-right tabular">{formatMontant(donnees.total.reste, devise)}</Td>
              <Td className="tabular">{formatTaux(donnees.total.taux)}</Td>
            </tr>
          </tfoot>
        </Table>
      )}
    </Card>
  );
}

// ─── 4. Journal de caisse du jour ───────────────────────────────────────────

function CaisseCard() {
  const [date, setDate] = useState(() => dateLocaleIso());
  const requete = useCaisse(date);
  const donnees = requete.data;
  const devise = donnees?.devise ?? 'FCFA';

  const exporter = () => {
    if (!donnees) return;
    telechargerCsv(
      `journal-caisse-${donnees.date}.csv`,
      ['Reçu', 'Élève', 'Classe', 'Type', 'Mode', 'Montant', 'Statut', 'Motif annulation'],
      donnees.journal.map((l) => [
        l.recuNumero,
        `${l.eleve.nom} ${l.eleve.prenom}`,
        l.classe ?? '',
        libelleType(l.type),
        libelleMode(l.mode),
        l.montant,
        l.statut === 'valide' ? 'Encaissé' : 'Annulé',
        l.motifAnnulation ?? '',
      ]),
    );
  };

  return (
    <Card
      title="Journal de caisse du jour"
      description="Encaissements et annulations d'une journée, ventilés par mode de paiement — net de caisse imprimable."
      actions={
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" icon={Printer} onClick={() => window.print()} disabled={!donnees}>
            Imprimer
          </Button>
          <BoutonExport onClick={exporter} disabled={!donnees || donnees.journal.length === 0} />
        </div>
      }
      padded={false}
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
        <div className="w-48">
          <Input label="Date de la caisse" type="date" value={date} onChange={(e) => setDate(e.target.value || dateLocaleIso())} />
        </div>
        {donnees ? (
          <p className="pb-1 text-[12.5px] text-muted">
            {formatNombre(donnees.journal.length)} opération(s) le {donnees.date}
            {donnees.annee ? ` · ${donnees.annee.libelle}` : ''}
          </p>
        ) : null}
      </div>

      {requete.isLoading ? (
        <div className="space-y-2 p-5" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-9" />)}</div>
      ) : requete.isError ? (
        <ErrorState message="Impossible de charger le journal de caisse." onRetry={() => void requete.refetch()} />
      ) : !donnees ? null : (
        <div className="space-y-4 p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label="Encaissements" value={formatMontant(donnees.encaissements.montant, devise)} hint={`${formatNombre(donnees.encaissements.nb)} reçu(s) émis`} icon={Wallet} />
            <StatCard label="Annulations" value={formatMontant(donnees.annulations.montant, devise)} hint={`${formatNombre(donnees.annulations.nb)} reçu(s) annulé(s)`} icon={AlertTriangle} />
            <StatCard label="Net de caisse" value={formatMontant(donnees.net, devise)} hint="Encaissements moins annulations" icon={Banknote} />
          </div>

          {donnees.parMode.length > 0 ? (
            <div className="rounded-lg border border-line">
              <Table>
                <thead>
                  <tr>
                    <Th>Mode</Th>
                    <Th className="text-right">Encaissements</Th>
                    <Th className="text-right">Montant encaissé</Th>
                    <Th className="text-right">Annulations</Th>
                    <Th className="text-right">Montant annulé</Th>
                    <Th className="text-right">Net</Th>
                  </tr>
                </thead>
                <tbody>
                  {donnees.parMode.map((ligne) => (
                    <tr key={ligne.mode}>
                      <Td className="font-medium text-ink">{libelleMode(ligne.mode)}</Td>
                      <Td className="text-right tabular">{formatNombre(ligne.nbEncaisse)}</Td>
                      <Td className="text-right tabular">{formatMontant(ligne.montantEncaisse, devise)}</Td>
                      <Td className="text-right tabular">{formatNombre(ligne.nbAnnules)}</Td>
                      <Td className="text-right tabular">{formatMontant(ligne.montantAnnule, devise)}</Td>
                      <Td className="text-right tabular font-medium text-ink">{formatMontant(ligne.net, devise)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          ) : null}

          {donnees.journal.length === 0 ? (
            <EmptyState icon={Banknote} title="Aucune opération ce jour" description="Aucun encaissement ni annulation enregistré à cette date." />
          ) : (
            <div className="rounded-lg border border-line">
              <Table>
                <thead>
                  <tr>
                    <Th>Reçu</Th>
                    <Th>Élève</Th>
                    <Th>Type</Th>
                    <Th>Mode</Th>
                    <Th className="text-right">Montant</Th>
                    <Th>Statut</Th>
                  </tr>
                </thead>
                <tbody>
                  {donnees.journal.map((ligne) => (
                    <tr key={ligne.id}>
                      <Td>
                        <span className="font-mono text-[12px] text-ink">{ligne.recuNumero}</span>
                        <p className="text-[11px] text-muted">{new Date(ligne.heure).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
                      </Td>
                      <Td>
                        <p className="text-ink-2">{ligne.eleve.nom} {ligne.eleve.prenom}</p>
                        <p className="text-[11px] text-muted">{ligne.classe ?? ligne.eleve.matricule}</p>
                      </Td>
                      <Td className="text-ink-2">{libelleType(ligne.type)}</Td>
                      <Td className="text-ink-2">{libelleMode(ligne.mode)}</Td>
                      <Td className="text-right tabular font-medium text-ink">{formatMontant(ligne.montant, devise)}</Td>
                      <Td>
                        {ligne.statut === 'valide' ? (
                          <Badge tone="ok">Encaissé</Badge>
                        ) : (
                          <Badge tone="danger">Annulé</Badge>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

// ─── Panneau ────────────────────────────────────────────────────────────────

export function EtatsPanel({ classes }: { classes: ClasseItem[] }) {
  return (
    <div className="space-y-4">
      <SousSeuilCard classes={classes} />
      <div className="grid gap-4 xl:grid-cols-2">
        <InscriptionsCard />
        <BilanCard />
      </div>
      <CaisseCard />
    </div>
  );
}
