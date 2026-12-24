import { useState } from 'react';
import { FileDown, GraduationCap } from 'lucide-react';
import { ApiError, telechargerFichier } from '@/lib/api';
import { useBulletinEleve, useMesBulletins } from '@/lib/queries';
import {
  abregeTypeNote,
  formatDate,
  formatDecimal,
  formatNote,
  libelleTypeNote,
} from '@/lib/format';
import type { BulletinEleveData, MesBulletins } from '@/lib/types';
import {
  Alert,
  Avatar,
  Badge,
  BadgeMoyenne,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';

function libelleRang(rang: number | null): string {
  if (rang === null) return '—';
  return rang === 1 ? '1er' : `${rang}e`;
}

/** Période par défaut : choix explicite, sinon dernière période renseignée, sinon période en cours. */
function choisirPeriode(periodes: MesBulletins['periodes'], choix: string | null) {
  const explicite = periodes.find((p) => p.id === choix);
  if (explicite) return explicite;
  const renseignees = periodes.filter((p) => p.nbNotes > 0);
  const derniereRenseignee = renseignees[renseignees.length - 1];
  if (derniereRenseignee) return derniereRenseignee;
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const enCours = periodes.find(
    (p) => p.dateDebut !== null && p.dateFin !== null && p.dateDebut <= aujourdhui && aujourdhui <= p.dateFin,
  );
  return enCours ?? periodes[0];
}

function CarteBulletin({ data }: { data: BulletinEleveData }) {
  const { eleve, periode, ecole, annee, classe } = data;
  const aDesNotes = eleve.moyenneGenerale !== null;
  const aDesAppreciations = eleve.matieres.some((matiere) => matiere.appreciation !== null);

  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-start justify-between gap-4 p-5">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar prenom={eleve.prenom} nom={eleve.nom} size="lg" />
          <div className="min-w-0">
            <p className="truncate text-[17px] font-semibold tracking-[-0.01em] text-ink">
              {eleve.prenom} {eleve.nom}
            </p>
            <p className="mt-0.5 text-[12.5px] text-muted">
              {classe.nom}
              {classe.serie ? ` série ${classe.serie}` : ''} · {annee.libelle}
            </p>
            <p className="font-mono text-[11px] text-muted">
              {eleve.matricule} · {ecole.nom}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Moyenne générale</p>
            {aDesNotes ? (
              <p className="mt-1 text-[26px] leading-none font-semibold tracking-[-0.02em] text-ink tabular">
                {formatDecimal(eleve.moyenneGenerale ?? 0, 2)}
                <span className="ml-1 text-[12px] font-normal text-muted">/ 20</span>
              </p>
            ) : (
              <p className="mt-1 text-[14px] text-muted">Pas encore de note</p>
            )}
            {eleve.mention ? (
              <p className="mt-1 text-[12px] text-muted">
                Mention : <span className="font-medium text-ink-2">{eleve.mention}</span>
              </p>
            ) : null}
          </div>
          <div>
            <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Rang</p>
            <p className="mt-1 text-[15px] font-medium text-ink tabular">
              {libelleRang(eleve.rang)}
              {eleve.rang !== null ? ` / ${eleve.effectifEvalues}` : ''}
            </p>
            {eleve.effectifEvalues < eleve.effectifClasse ? (
              <p className="mt-1 text-[12px] text-muted">
                {eleve.effectifEvalues} élève{eleve.effectifEvalues > 1 ? 's' : ''} évalué
                {eleve.effectifEvalues > 1 ? 's' : ''} sur {eleve.effectifClasse} inscrit
                {eleve.effectifClasse > 1 ? 's' : ''}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-2.5">
        <p className="text-[12.5px] text-muted">
          Période : <span className="font-medium text-ink-2">{periode.nom}</span>
          {periode.dateDebut && periode.dateFin
            ? ` · du ${formatDate(periode.dateDebut)} au ${formatDate(periode.dateFin)}`
            : ''}
        </p>
        {periode.verrouillee ? <Badge tone="warn">Période clôturée</Badge> : <Badge tone="accent">Période ouverte</Badge>}
      </div>

      {!aDesNotes ? (
        <EmptyState
          icon={GraduationCap}
          title="Aucune note pour cette période"
          description="Les résultats apparaîtront dès que les enseignants auront saisi les notes."
        />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Matière</Th>
                <Th className="text-center">Coef.</Th>
                <Th>Notes</Th>
                <Th className="text-right">Moyenne</Th>
                <Th className="text-right">Rang</Th>
                {aDesAppreciations ? <Th className="hidden lg:table-cell">Appréciation</Th> : null}
              </tr>
            </thead>
            <tbody>
              {eleve.matieres.map((matiere) => (
                <tr key={matiere.classeMatiereId} className="transition-colors hover:bg-surface-2/40">
                  <Td>
                    <span className="font-medium text-ink">{matiere.nom}</span>
                    <span className="ml-1.5 rounded bg-surface-2 px-1 py-0.5 font-mono text-[10.5px] text-muted">
                      {matiere.code}
                    </span>
                  </Td>
                  <Td className="text-center tabular">{matiere.coefficient}</Td>
                  <Td>
                    {matiere.notes.length === 0 ? (
                      <span className="text-[12px] text-muted">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {matiere.notes.map((note) => (
                          <span
                            key={note.id}
                            title={libelleTypeNote(note.type)}
                            className="rounded border border-line bg-paper px-1 py-0.5 font-mono text-[10.5px] whitespace-nowrap text-ink-2"
                          >
                            <span className="text-muted">{abregeTypeNote(note.type)}</span> {formatNote(note.valeur)}
                          </span>
                        ))}
                      </div>
                    )}
                  </Td>
                  <Td className="text-right">
                    <BadgeMoyenne valeur={matiere.moyenne} />
                  </Td>
                  <Td className="text-right tabular">{matiere.rang ?? '—'}</Td>
                  {aDesAppreciations ? (
                    <Td className="hidden lg:table-cell">
                      <p className="max-w-[240px] text-[12px] leading-snug text-muted">
                        {matiere.appreciation ?? '—'}
                      </p>
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </Table>

          <div className="grid grid-cols-2 gap-3 border-t border-line px-5 py-3.5 text-[12.5px] sm:grid-cols-4">
            <div>
              <p className="text-muted">Total points</p>
              <p className="font-mono text-[13px] text-ink tabular">
                {formatDecimal(eleve.totalPoints, 2)} / {formatDecimal(eleve.totalCoefficients, 0)}
              </p>
            </div>
            <div>
              <p className="text-muted">Élèves évalués</p>
              <p className="text-[13px] text-ink tabular">{eleve.effectifEvalues}</p>
            </div>
            <div>
              <p className="text-muted">Absences</p>
              <p className="text-[13px] text-ink tabular">
                {eleve.absences.total === 0
                  ? 'Aucune'
                  : `${eleve.absences.total} · ${eleve.absences.justifiees} justifiée${eleve.absences.justifiees > 1 ? 's' : ''}`}
              </p>
            </div>
            <div>
              <p className="text-muted">Retards</p>
              <p className="text-[13px] text-ink tabular">{eleve.absences.retards}</p>
            </div>
          </div>

          {eleve.appreciationGenerale ? (
            <div className="border-t border-line px-5 py-4">
              <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                Appréciation du conseil de classe
              </p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{eleve.appreciationGenerale}</p>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}

/** Bulletins consultables par un parent (ses enfants) ou un élève (lui-même). */
export function MesBulletinsPanel() {
  const { data, isLoading, isError, refetch } = useMesBulletins();
  const [eleveChoisi, setEleveChoisi] = useState<string | null>(null);
  const [periodeChoisie, setPeriodeChoisie] = useState<string | null>(null);
  const [pdfEnCours, setPdfEnCours] = useState(false);
  const [erreurPdf, setErreurPdf] = useState<string | null>(null);

  const eleve = data?.eleves.find((e) => e.id === eleveChoisi) ?? data?.eleves[0];
  const periode = data ? choisirPeriode(data.periodes, periodeChoisie) : undefined;
  const bulletin = useBulletinEleve(eleve ? eleve.id : null, periode ? periode.id : null);

  async function telecharger() {
    if (!eleve || !periode) return;
    setErreurPdf(null);
    setPdfEnCours(true);
    try {
      await telechargerFichier(
        `/bulletins/${encodeURIComponent(eleve.id)}/pdf?periodeId=${encodeURIComponent(periode.id)}`,
        'bulletin.pdf',
      );
    } catch (err) {
      setErreurPdf(err instanceof ApiError ? err.message : 'Téléchargement impossible. Réessayez.');
    } finally {
      setPdfEnCours(false);
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-20" />
        <Skeleton className="h-80" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <Card>
        <ErrorState onRetry={() => void refetch()} />
      </Card>
    );
  }
  if (!data.annee || data.eleves.length === 0 || data.periodes.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={GraduationCap}
          title="Aucun bulletin disponible"
          description={
            !data.annee
              ? 'Aucune année scolaire active pour le moment.'
              : data.periodes.length === 0
                ? 'Les périodes de l’année ne sont pas encore définies.'
                : 'Aucun élève rattaché à ce compte pour l’année en cours.'
          }
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card padded={false}>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
          {data.eleves.length > 1 ? (
            <Select
              label="Élève"
              value={eleve?.id ?? ''}
              onChange={(evenement) => setEleveChoisi(evenement.target.value)}
            >
              {data.eleves.map((enfant) => (
                <option key={enfant.id} value={enfant.id}>
                  {enfant.prenom} {enfant.nom}
                  {enfant.classe ? ` — ${enfant.classe.nom}` : ''}
                </option>
              ))}
            </Select>
          ) : (
            <div>
              <p className="text-[13px] font-medium text-ink-2">Élève</p>
              <p className="mt-1.5 text-[13.5px] font-medium text-ink">
                {eleve?.prenom} {eleve?.nom}
              </p>
              <p className="font-mono text-[11px] text-muted">
                {eleve?.classe?.nom ?? 'Sans classe'} · {eleve?.matricule}
              </p>
            </div>
          )}
          <Select
            label="Période"
            value={periode?.id ?? ''}
            onChange={(evenement) => setPeriodeChoisie(evenement.target.value)}
          >
            {data.periodes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom}
                {p.nbNotes === 0 ? ' · aucune note' : ''}
              </option>
            ))}
          </Select>
          <Button
            variant="secondary"
            icon={FileDown}
            loading={pdfEnCours}
            disabled={!bulletin.data || pdfEnCours}
            onClick={() => void telecharger()}
          >
            Télécharger le PDF
          </Button>
        </div>
        {erreurPdf ? (
          <div className="px-4 pb-3">
            <Alert>{erreurPdf}</Alert>
          </div>
        ) : null}
      </Card>

      {bulletin.isError ? (
        <Card>
          <ErrorState
            message={
              bulletin.error instanceof ApiError ? bulletin.error.message : 'Bulletin indisponible pour cette période.'
            }
            onRetry={() => void bulletin.refetch()}
          />
        </Card>
      ) : bulletin.isLoading || !bulletin.data ? (
        <Skeleton className="h-96" />
      ) : (
        <CarteBulletin data={bulletin.data} />
      )}
    </div>
  );
}
