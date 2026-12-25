import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CalendarCheck,
  Download,
  Target,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useStatistiquesPilotage } from '@/lib/queries';
import { telechargerCsv } from '@/lib/csv';
import {
  formatDate,
  formatDecimal,
  formatMontant,
  formatNombre,
  libelleDiscipline,
  libelleModePaiement,
  nomComplet,
} from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  ProgressBar,
  Select,
  Skeleton,
  StatCard,
  Table,
  Td,
  Th,
} from '@/components/ui';

const AXE = {
  tickLine: false,
  axisLine: false,
  tick: { fill: 'var(--muted)', fontSize: 12 },
} as const;

const STYLE_BULLE = {
  background: 'var(--surface)',
  border: '1px solid var(--line)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--ink)',
  boxShadow: 'none',
} as const;

const pct = (valeur: number | null): string => (valeur === null ? '—' : `${formatDecimal(valeur, 1)} %`);

function resumeMentions(mentions: Record<string, number>): string {
  const entrees = Object.entries(mentions).sort((a, b) => b[1] - a[1]);
  if (entrees.length === 0) return '—';
  return entrees.map(([label, nombre]) => `${label} ${nombre}`).join(' · ');
}

function dominante(mentions: Record<string, number>): string | null {
  const entrees = Object.entries(mentions).sort((a, b) => b[1] - a[1]);
  return entrees[0]?.[0] ?? null;
}

function StatistiquesSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Chargement des statistiques">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-[122px]" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <Skeleton className="h-[320px] lg:col-span-6" />
        <Skeleton className="h-[320px] lg:col-span-6" />
        <Skeleton className="h-[320px] lg:col-span-5" />
        <Skeleton className="h-[320px] lg:col-span-7" />
      </div>
    </div>
  );
}

export function StatistiquesPanel() {
  const [anneeId, setAnneeId] = useState<string | null>(null);
  const { data, isLoading, isError, refetch } = useStatistiquesPilotage(anneeId);

  if (isLoading) return <StatistiquesSkeleton />;
  if (isError || !data) {
    return (
      <Card>
        <ErrorState message="Impossible de charger les statistiques de l’année." onRetry={() => void refetch()} />
      </Card>
    );
  }

  const { annee, annees, devise, effectifs, reussite, finances, assiduite, discipline, impayes } = data;
  const mentionTop = dominante(reussite.globale.mentions);
  const modesTotal = finances.encaisse;
  const sansNotes = reussite.parPeriode.every((p) => p.moyenne === null) && reussite.globale.moyenne === null;

  const exporterReussite = () =>
    telechargerCsv(
      `reussite-par-classe-${annee.libelle}`,
      ['Classe', 'Effectif', 'Évalués', 'Moyenne', 'Minimum', 'Maximum', 'Taux de réussite (%)', 'Mentions'],
      reussite.parClasse.map((c) => [
        c.nom,
        c.effectif,
        c.evalues,
        c.moyenne,
        c.min,
        c.max,
        c.tauxReussite,
        resumeMentions(c.mentions),
      ]),
    );

  const exporterFinances = () =>
    telechargerCsv(
      `finances-par-classe-${annee.libelle}`,
      ['Classe', 'Effectif', 'Facturé', 'Remises', 'Net à payer', 'Encaissé', 'Reste', 'Taux de recouvrement (%)'],
      [
        ...finances.parClasse.map((c) => [
          c.nom,
          c.effectif,
          c.facture,
          c.remise,
          c.montantDu,
          c.encaisse,
          c.reste,
          c.tauxRecouvrement,
        ]),
        [
          'Total',
          effectifs.total,
          finances.factureTotale,
          finances.remisesTotales,
          finances.montantDuTotal,
          finances.encaisse,
          finances.reste,
          finances.tauxRecouvrement,
        ],
      ],
    );

  const exporterAssiduite = () =>
    telechargerCsv(
      `assiduite-par-classe-${annee.libelle}`,
      ['Classe', 'Absences', 'Absences justifiées', 'Absences non justifiées', 'Retards', 'Taux de présence (%)'],
      assiduite.parClasse.map((c) => [
        c.nom,
        c.absences,
        c.absencesJustifiees,
        c.absencesNonJustifiees,
        c.retards,
        c.tauxPresence,
      ]),
    );

  const exporterImpayes = () =>
    telechargerCsv(
      `impayes-a-relancer-${annee.libelle}`,
      ['Élève', 'Matricule', 'Classe', 'Montant échu', 'Solde total', 'Jours de retard max', 'Échéances en retard', 'Tuteur', 'Téléphone'],
      impayes.liste.map((l) => [
        nomComplet(l),
        l.matricule,
        l.classe?.nom ?? '',
        l.montantEchu,
        l.soldeTotal,
        l.joursRetardMax,
        l.echeances.map((e) => `${e.libelle} (${formatDate(e.dateLimite)} · ${formatMontant(e.reste, devise)})`).join(' | '),
        l.tuteur ? `${l.tuteur.prenom} ${l.tuteur.nom} (${l.tuteur.lien})` : '',
        l.tuteur?.telephone ?? '',
      ]),
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-full max-w-xs">
          <Select
            label="Année scolaire"
            value={anneeId ?? annee.id}
            onChange={(evenement) => setAnneeId(evenement.target.value)}
          >
            {annees.map((element) => (
              <option key={element.id} value={element.id}>
                {element.libelle}
                {element.active ? ' · en cours' : element.clotureeLe ? ' · clôturée' : ''}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={annee.active ? 'accent' : 'neutral'}>
            {annee.active ? 'Année en cours' : annee.clotureeLe ? 'Année clôturée' : 'Année archivée'}
          </Badge>
          <Badge tone="neutral">
            {formatDate(annee.dateDebut)} → {formatDate(annee.dateFin)}
          </Badge>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Effectif"
          value={formatNombre(effectifs.total)}
          hint={`${effectifs.filles} filles · ${effectifs.garcons} garçons`}
          icon={Users}
        />
        <StatCard
          label="Moyenne générale"
          value={reussite.globale.moyenne === null ? '—' : `${formatDecimal(reussite.globale.moyenne, 2)} / 20`}
          hint={
            reussite.globale.moyenne === null
              ? 'Aucune note saisie'
              : `${reussite.globale.evalues} élèves évalués${mentionTop ? ` · mention dominante : ${mentionTop}` : ''}`
          }
          icon={Target}
        />
        <StatCard
          label="Taux de réussite"
          value={pct(reussite.globale.tauxReussite)}
          hint="Élèves à 10/20 ou plus (moyenne annuelle)"
          icon={TrendingUp}
        />
        <StatCard
          label="Taux de recouvrement"
          value={`${formatDecimal(finances.tauxRecouvrement, 1)} %`}
          hint={`${formatMontant(finances.encaisse, devise)} encaissés sur ${formatMontant(finances.montantDuTotal, devise)}`}
          icon={Wallet}
        />
        <StatCard
          label="Taux de présence"
          value={pct(assiduite.tauxPresence)}
          hint={`${assiduite.absences} absences · ${assiduite.retards} retards sur ${assiduite.joursOuvres} jours`}
          icon={CalendarCheck}
        />
      </div>

      {sansNotes ? (
        <Card>
          <EmptyState
            icon={TrendingUp}
            title="Aucune note sur cette année"
            description="La réussite par période et par classe s’affichera dès que des notes seront saisies."
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <Card
            className="lg:col-span-6"
            title="Moyenne par période"
            description="Moyenne générale des élèves évalués (sur 20)"
          >
            <div className="h-[232px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={reussite.parPeriode} margin={{ top: 8, right: 4, left: -22, bottom: 0 }} barSize={42}>
                  <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
                  <XAxis dataKey="nom" {...AXE} />
                  <YAxis domain={[0, 20]} width={44} {...AXE} />
                  <Tooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={STYLE_BULLE} labelStyle={{ color: 'var(--ink)', fontWeight: 600 }} itemStyle={{ color: 'var(--ink-2)' }} />
                  <Bar dataKey="moyenne" name="Moyenne /20" fill="var(--accent)" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-[12px] text-muted">
              {reussite.parPeriode.map((periode) => (
                <span key={periode.periodeId}>
                  {periode.nom} :{' '}
                  <span className="font-medium text-ink">{pct(periode.tauxReussite)}</span> de réussite
                  {periode.evalues > 0 ? ` · ${periode.evalues}/${periode.effectif} évalués` : ' · aucun élève évalué'}
                </span>
              ))}
            </div>
          </Card>

          <Card
            className="lg:col-span-6"
            title="Moyenne annuelle par classe"
            description="Moyenne des élèves évalués sur l’année (sur 20)"
          >
            <div className="h-[232px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={reussite.parClasse} margin={{ top: 8, right: 4, left: -22, bottom: 0 }} barSize={42}>
                  <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
                  <XAxis dataKey="nom" {...AXE} />
                  <YAxis domain={[0, 20]} width={44} {...AXE} />
                  <Tooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={STYLE_BULLE} labelStyle={{ color: 'var(--ink)', fontWeight: 600 }} itemStyle={{ color: 'var(--ink-2)' }} />
                  <Bar dataKey="moyenne" name="Moyenne /20" fill="var(--accent)" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-[12px] text-muted">
              {reussite.parClasse.map((classe) => (
                <span key={classe.classeId}>
                  {classe.nom} :{' '}
                  <span className="font-medium text-ink">{pct(classe.tauxReussite)}</span>
                  {classe.evalues > 0 ? ` de réussite · ${classe.evalues}/${classe.effectif} évalués` : ' · aucun élève évalué'}
                </span>
              ))}
            </div>
          </Card>

          <Card
            className="lg:col-span-5"
            title="Effectifs et parité par classe"
            description={`${formatNombre(effectifs.total)} élèves inscrits`}
          >
            <div className="h-[232px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={effectifs.parClasse} margin={{ top: 8, right: 4, left: -22, bottom: 0 }} barSize={34}>
                  <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
                  <XAxis dataKey="nom" {...AXE} />
                  <YAxis allowDecimals={false} width={44} {...AXE} />
                  <Tooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={STYLE_BULLE} labelStyle={{ color: 'var(--ink)', fontWeight: 600 }} itemStyle={{ color: 'var(--ink-2)' }} />
                  <Bar dataKey="filles" name="Filles" stackId="effectif" fill="var(--accent)" />
                  <Bar dataKey="garcons" name="Garçons" stackId="effectif" fill="var(--amber)" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-[12px] text-muted">
              <span>
                Part des filles :{' '}
                <span className="font-medium text-ink">
                  {effectifs.total > 0 ? `${formatDecimal((effectifs.filles / effectifs.total) * 100, 1)} %` : '—'}
                </span>
              </span>
              <span>
                Entrées disciplinaires : <span className="font-medium text-ink">{discipline.total}</span>
                {discipline.total > 0
                  ? ` (${Object.entries(discipline.parType)
                      .map(([type, nombre]) => `${libelleDiscipline(type)} ${nombre}`)
                      .join(' · ')})`
                  : ''}
              </span>
            </div>
          </Card>

          <Card
            className="lg:col-span-7"
            title="Recouvrement par classe"
            description={`${formatMontant(finances.encaisse, devise)} encaissés · reste ${formatMontant(finances.reste, devise)}`}
          >
            <div className="h-[232px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={finances.parClasse} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barSize={34}>
                  <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
                  <XAxis dataKey="nom" {...AXE} />
                  <YAxis width={70} {...AXE} tickFormatter={(valeur: number) => formatNombre(valeur)} />
                  <Tooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={STYLE_BULLE} labelStyle={{ color: 'var(--ink)', fontWeight: 600 }} itemStyle={{ color: 'var(--ink-2)' }} />
                  <Bar dataKey="encaisse" name="Encaissé" stackId="argent" fill="var(--ok)" />
                  <Bar dataKey="reste" name="Reste à recouvrer" stackId="argent" fill="var(--amber)" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-[12px] text-muted">
              {finances.parClasse.map((classe) => (
                <span key={classe.classeId}>
                  {classe.nom} : <span className="font-medium text-ink">{formatDecimal(classe.tauxRecouvrement, 1)} %</span>
                </span>
              ))}
            </div>
          </Card>
        </div>
      )}

      <Card
        title="Réussite par classe"
        description="Moyenne annuelle (toutes périodes), écart min–max et mentions"
        padded={false}
        actions={
          <Button variant="secondary" size="sm" icon={Download} onClick={exporterReussite}>
            Exporter
          </Button>
        }
      >
        <Table>
          <thead>
            <tr>
              <Th>Classe</Th>
              <Th className="text-right">Effectif</Th>
              <Th className="text-right">Évalués</Th>
              <Th className="text-right">Moyenne</Th>
              <Th className="text-right">Min – Max</Th>
              <Th className="text-right">Taux de réussite</Th>
              <Th>Mentions</Th>
            </tr>
          </thead>
          <tbody>
            {reussite.parClasse.map((classe) => (
              <tr key={classe.classeId}>
                <Td>
                  <span className="font-medium text-ink">{classe.nom}</span>
                </Td>
                <Td className="text-right tabular-nums">{classe.effectif}</Td>
                <Td className="text-right tabular-nums">{classe.evalues}</Td>
                <Td className="text-right font-medium tabular-nums">
                  {classe.moyenne === null ? '—' : formatDecimal(classe.moyenne, 2)}
                </Td>
                <Td className="text-right text-muted tabular-nums">
                  {classe.min === null ? '—' : `${formatDecimal(classe.min, 1)} – ${formatDecimal(classe.max ?? 0, 1)}`}
                </Td>
                <Td className="text-right tabular-nums">{pct(classe.tauxReussite)}</Td>
                <Td>
                  <span className="text-[12px] text-muted">{resumeMentions(classe.mentions)}</span>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <div className="grid gap-4 lg:grid-cols-12">
        <Card
          className="lg:col-span-8"
          title="Finances par classe"
          description={`Facturé ${formatMontant(finances.factureTotale, devise)} · remises ${formatMontant(finances.remisesTotales, devise)} · net ${formatMontant(finances.montantDuTotal, devise)}`}
          padded={false}
          actions={
            <Button variant="secondary" size="sm" icon={Download} onClick={exporterFinances}>
              Exporter
            </Button>
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>Classe</Th>
                <Th className="text-right">Facturé</Th>
                <Th className="text-right">Remises</Th>
                <Th className="text-right">Net à payer</Th>
                <Th className="text-right">Encaissé</Th>
                <Th className="text-right">Reste</Th>
                <Th className="w-32">Taux</Th>
              </tr>
            </thead>
            <tbody>
              {finances.parClasse.map((classe) => (
                <tr key={classe.classeId}>
                  <Td>
                    <span className="font-medium text-ink">{classe.nom}</span>
                    <span className="ml-1.5 text-[12px] text-muted">({classe.effectif})</span>
                  </Td>
                  <Td className="text-right tabular-nums">{formatMontant(classe.facture, devise)}</Td>
                  <Td className="text-right tabular-nums text-muted">{formatMontant(classe.remise, devise)}</Td>
                  <Td className="text-right tabular-nums">{formatMontant(classe.montantDu, devise)}</Td>
                  <Td className="text-right tabular-nums">{formatMontant(classe.encaisse, devise)}</Td>
                  <Td className="text-right tabular-nums">{formatMontant(classe.reste, devise)}</Td>
                  <Td>
                    <div className="flex items-center gap-2">
                      <ProgressBar valeur={classe.tauxRecouvrement} className="flex-1" />
                      <span className="w-12 text-right text-[12px] tabular-nums">{formatDecimal(classe.tauxRecouvrement, 1)} %</span>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>

        <Card
          className="lg:col-span-4"
          title="Encaissements par mode"
          description="Paiements validés de l’année"
          padded={false}
        >
          {finances.parMode.length === 0 ? (
            <EmptyState icon={Wallet} title="Aucun encaissement" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Mode</Th>
                  <Th className="text-right">Opérations</Th>
                  <Th className="text-right">Montant</Th>
                </tr>
              </thead>
              <tbody>
                {finances.parMode.map((mode) => (
                  <tr key={mode.mode}>
                    <Td>
                      <span className="font-medium text-ink">{libelleModePaiement(mode.mode)}</span>
                      <ProgressBar
                        valeur={modesTotal > 0 ? (mode.montant / modesTotal) * 100 : 0}
                        className="mt-1.5"
                      />
                    </Td>
                    <Td className="text-right tabular-nums">{mode.nb}</Td>
                    <Td className="text-right tabular-nums">{formatMontant(mode.montant, devise)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      <Card
        title="Assiduité par classe"
        description={`${assiduite.joursOuvres} jours ouvrés sur la période · ${assiduite.absences} absences dont ${assiduite.absencesNonJustifiees} non justifiées`}
        padded={false}
        actions={
          <Button variant="secondary" size="sm" icon={Download} onClick={exporterAssiduite}>
            Exporter
          </Button>
        }
      >
        <Table>
          <thead>
            <tr>
              <Th>Classe</Th>
              <Th className="text-right">Absences</Th>
              <Th className="text-right">Justifiées</Th>
              <Th className="text-right">Non justifiées</Th>
              <Th className="text-right">Retards</Th>
              <Th className="text-right">Taux de présence</Th>
            </tr>
          </thead>
          <tbody>
            {assiduite.parClasse.map((classe) => (
              <tr key={classe.classeId}>
                <Td>
                  <span className="font-medium text-ink">{classe.nom}</span>
                </Td>
                <Td className="text-right tabular-nums">{classe.absences}</Td>
                <Td className="text-right tabular-nums">{classe.absencesJustifiees}</Td>
                <Td className="text-right tabular-nums">{classe.absencesNonJustifiees}</Td>
                <Td className="text-right tabular-nums">{classe.retards}</Td>
                <Td className="text-right tabular-nums">{pct(classe.tauxPresence)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <Card
        title="Impayés à relancer"
        description={
          impayes.disponible
            ? `${impayes.total} élève${impayes.total > 1 ? 's' : ''} avec échéance échue · ${formatMontant(impayes.montant, devise)} échus`
            : 'Les relances sont calculées pour l’année en cours uniquement.'
        }
        padded={false}
        actions={
          impayes.disponible && impayes.liste.length > 0 ? (
            <Button variant="secondary" size="sm" icon={Download} onClick={exporterImpayes}>
              Exporter
            </Button>
          ) : undefined
        }
      >
        {!impayes.disponible ? (
          <div className="px-5 py-8 text-center text-[13px] text-muted">
            Cette année est clôturée : consultez les impayés depuis l’année en cours.
          </div>
        ) : impayes.liste.length === 0 ? (
          <EmptyState icon={AlertTriangle} title="Aucun impayé échu" description="Toutes les échéances passées sont réglées." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Élève</Th>
                <Th>Classe</Th>
                <Th>Échéances en retard</Th>
                <Th className="text-right">Montant échu</Th>
                <Th className="text-right">Solde total</Th>
                <Th>Tuteur à contacter</Th>
              </tr>
            </thead>
            <tbody>
              {impayes.liste.map((ligne) => (
                <tr key={ligne.eleveId}>
                  <Td>
                    <span className="font-medium text-ink">{nomComplet(ligne)}</span>
                    <div className="font-mono text-[11px] text-muted">{ligne.matricule}</div>
                  </Td>
                  <Td>{ligne.classe ? <Badge tone="accent">{ligne.classe.nom}</Badge> : '—'}</Td>
                  <Td>
                    <div className="space-y-1">
                      {ligne.echeances.map((echeance) => (
                        <div key={echeance.libelle} className="text-[12px]">
                          <span className="text-ink-2">{echeance.libelle}</span>
                          <span className="text-muted">
                            {' '}
                            · échue le {formatDate(echeance.dateLimite)} · {formatMontant(echeance.reste, devise)} ·{' '}
                            {echeance.joursRetard} j de retard
                          </span>
                        </div>
                      ))}
                    </div>
                  </Td>
                  <Td className="text-right font-medium tabular-nums">{formatMontant(ligne.montantEchu, devise)}</Td>
                  <Td className="text-right tabular-nums">{formatMontant(ligne.soldeTotal, devise)}</Td>
                  <Td>
                    {ligne.tuteur ? (
                      <>
                        <div className="text-[12.5px] text-ink">{nomComplet(ligne.tuteur)}</div>
                        <div className="text-[12px] text-muted">
                          {ligne.tuteur.lien}
                          {ligne.tuteur.telephone ? ` · ${ligne.tuteur.telephone}` : ''}
                        </div>
                      </>
                    ) : (
                      <span className="text-[12px] text-muted">Aucun tuteur renseigné</span>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
