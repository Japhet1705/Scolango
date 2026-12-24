import { useState } from 'react';
import { CalendarX, Eye, ShieldCheck, TrendingDown, Users } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useJustifierPresence, usePresenceEleve, useSuiviPresences } from '@/lib/queries';
import { formatDate, formatDecimal, libelleStatutPresence, nomComplet } from '@/lib/format';
import type { ClasseItem, PeriodeItem, SuiviPresenceEleve } from '@/lib/types';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Modal,
  Select,
  Skeleton,
  StatCard,
  Table,
  Td,
  Th,
} from '@/components/ui';

function TauxBadge({ taux }: { taux: number | null }) {
  if (taux === null) return <span className="text-[12.5px] text-muted">—</span>;
  const ton = taux >= 95 ? 'ok' : taux >= 85 ? 'warn' : 'danger';
  return (
    <Badge tone={ton} className="font-mono tabular">
      {formatDecimal(taux, 1)} %
    </Badge>
  );
}

function AbsencesEleveModal({
  eleve,
  periodeId,
  ouvert,
  onFermer,
  peutSaisir,
}: {
  eleve: SuiviPresenceEleve | null;
  periodeId: string | null;
  ouvert: boolean;
  onFermer: () => void;
  peutSaisir: boolean;
}) {
  const detail = usePresenceEleve(ouvert && eleve ? eleve.eleveId : null, periodeId);
  const justifier = useJustifierPresence();
  const [erreur, setErreur] = useState<string | null>(null);

  async function basculer(id: string, justifie: boolean) {
    setErreur(null);
    try {
      await justifier.mutateAsync({ id, justifie });
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Action impossible. Réessayez.');
    }
  }

  const data = detail.data;

  return (
    <Modal
      ouvert={ouvert}
      onFermer={onFermer}
      large
      titre={eleve ? `Absences de ${nomComplet(eleve)}` : 'Absences'}
      description={
        data
          ? data.periode
            ? data.periode.nom
            : data.du && data.au
              ? `Du ${formatDate(data.du)} au ${formatDate(data.au)}`
              : undefined
          : 'Chargement…'
      }
      footer={
        <Button variant="secondary" onClick={onFermer}>
          Fermer
        </Button>
      }
    >
      {detail.isError ? (
        <ErrorState
          message={detail.error instanceof ApiError ? detail.error.message : 'Absences indisponibles.'}
          onRetry={() => void detail.refetch()}
        />
      ) : detail.isLoading || !data ? (
        <Skeleton className="h-40" />
      ) : (
        <div className="space-y-3">
          {erreur ? <Alert>{erreur}</Alert> : null}
          <div className="grid grid-cols-2 gap-3 rounded-md border border-line bg-paper px-3 py-2.5 text-[12.5px] sm:grid-cols-4">
            <div>
              <p className="text-muted">Absences</p>
              <p className="font-mono text-[13px] text-ink tabular">{data.resume.absences}</p>
            </div>
            <div>
              <p className="text-muted">Justifiées</p>
              <p className="font-mono text-[13px] text-ink tabular">{data.resume.absencesJustifiees}</p>
            </div>
            <div>
              <p className="text-muted">Retards</p>
              <p className="font-mono text-[13px] text-ink tabular">{data.resume.retards}</p>
            </div>
            <div>
              <p className="text-muted">Taux de présence</p>
              <p className="font-mono text-[13px] text-ink tabular">
                {data.resume.tauxPresence === null ? '—' : `${formatDecimal(data.resume.tauxPresence, 1)} %`}
              </p>
            </div>
          </div>

          {data.evenements.length === 0 ? (
            <EmptyState
              icon={CalendarX}
              title="Aucune absence"
              description="Aucune absence ni retard enregistré sur cette période."
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Statut</Th>
                  <Th>Motif</Th>
                  <Th>Séance</Th>
                  <Th>Justification</Th>
                  <Th className="text-right">Action</Th>
                </tr>
              </thead>
              <tbody>
                {data.evenements.map((evt) => {
                  const accord = evt.statut === 'absent' ? 'Justifiée' : 'Justifié';
                  return (
                    <tr key={evt.id} className="transition-colors hover:bg-surface-2/40">
                      <Td className="whitespace-nowrap">{formatDate(evt.date)}</Td>
                      <Td>
                        <Badge tone={evt.statut === 'absent' ? 'danger' : 'warn'}>
                          {libelleStatutPresence(evt.statut)}
                        </Badge>
                      </Td>
                      <Td>
                        <span className="text-[12.5px] text-ink-2">{evt.motif ?? '—'}</span>
                      </Td>
                      <Td>
                        {evt.creneau ? (
                          <span className="text-[12px] whitespace-nowrap text-muted">
                            {evt.creneau.matiere.code} · {evt.creneau.heureDebut}–{evt.creneau.heureFin}
                          </span>
                        ) : (
                          <span className="text-[12px] text-muted">Journée</span>
                        )}
                      </Td>
                      <Td>
                        {evt.justifie ? (
                          <Badge tone="ok">{accord}</Badge>
                        ) : (
                          <Badge tone="neutral">Non {accord.toLowerCase()}</Badge>
                        )}
                      </Td>
                      <Td className="text-right">
                        {peutSaisir ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={justifier.isPending && justifier.variables?.id === evt.id}
                            onClick={() => void basculer(evt.id, !evt.justifie)}
                          >
                            {evt.justifie ? 'Déjustifier' : 'Justifier'}
                          </Button>
                        ) : (
                          <span className="text-[12px] text-muted">—</span>
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </div>
      )}
    </Modal>
  );
}

export function SuiviPresencesPanel({
  classes,
  periodes,
  peutSaisir,
}: {
  classes: ClasseItem[];
  periodes: PeriodeItem[];
  peutSaisir: boolean;
}) {
  const [classeChoisie, setClasseChoisie] = useState<string | null>(null);
  const [periodeChoisie, setPeriodeChoisie] = useState<string>('annee');
  const [eleveOuvert, setEleveOuvert] = useState<SuiviPresenceEleve | null>(null);

  const classe = classes.find((c) => c.id === classeChoisie) ?? classes[0];
  const periodeId =
    periodeChoisie === 'annee' ? null : (periodes.find((p) => p.id === periodeChoisie)?.id ?? null);
  const suivi = useSuiviPresences(classe?.id ?? null, periodeId);

  if (classes.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={Users}
          title="Aucune classe ouverte"
          description="Créez une classe et inscrivez des élèves pour suivre les absences."
        />
      </Card>
    );
  }

  const data = suivi.data;

  return (
    <div className="space-y-4">
      <Card padded={false}>
        <div className="grid gap-3 p-4 sm:grid-cols-2">
          <Select
            label="Classe"
            value={classe?.id ?? ''}
            onChange={(evenement) => setClasseChoisie(evenement.target.value)}
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom} · {c.effectif} élève{c.effectif > 1 ? 's' : ''}
              </option>
            ))}
          </Select>
          <Select
            label="Période"
            value={periodeId ?? 'annee'}
            onChange={(evenement) => setPeriodeChoisie(evenement.target.value)}
          >
            <option value="annee">Année scolaire (complète)</option>
            {periodes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {suivi.isError ? (
        <Card>
          <ErrorState
            message={suivi.error instanceof ApiError ? suivi.error.message : 'Suivi des absences indisponible.'}
            onRetry={() => void suivi.refetch()}
          />
        </Card>
      ) : suivi.isLoading || !data ? (
        <div className="space-y-4" aria-busy="true">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[122px]" />
            ))}
          </div>
          <Skeleton className="h-72" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Taux de présence moyen"
              value={
                data.statistiques.tauxPresence === null
                  ? '—'
                  : `${formatDecimal(data.statistiques.tauxPresence, 1)} %`
              }
              hint={`${data.joursOuvres} jours de classe sur la période`}
              icon={ShieldCheck}
            />
            <StatCard
              label="Absences"
              value={data.statistiques.absences}
              hint={`${data.statistiques.absencesJustifiees} justifiée${data.statistiques.absencesJustifiees > 1 ? 's' : ''} · ${data.statistiques.absencesNonJustifiees} non justifiée${data.statistiques.absencesNonJustifiees > 1 ? 's' : ''}`}
              icon={CalendarX}
            />
            <StatCard
              label="Retards"
              value={data.statistiques.retards}
              hint="Retards enregistrés sur la période"
              icon={TrendingDown}
            />
            <StatCard
              label="Élèves suivis"
              value={data.statistiques.effectif}
              hint={`Du ${formatDate(data.du)} au ${formatDate(data.au)}`}
              icon={Users}
            />
          </div>

          <Card
            padded={false}
            title={`Absences par élève — ${data.classe.nom}`}
            description={`${data.periode ? data.periode.nom : 'Année scolaire'} · classement par nombre d’absences`}
          >
            {data.eleves.length === 0 ? (
              <EmptyState
                icon={CalendarX}
                title="Aucun élève inscrit"
                description="Cette classe ne compte aucun élève actif sur l’année."
              />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Élève</Th>
                    <Th className="text-right">Absences</Th>
                    <Th className="text-right">Justifiées</Th>
                    <Th className="text-right">Non justifiées</Th>
                    <Th className="text-right">Retards</Th>
                    <Th className="text-right">Taux de présence</Th>
                    <Th className="text-right">Détail</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.eleves.map((ligne) => (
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
                      <Td className="text-right font-mono tabular">
                        {ligne.absences > 0 ? (
                          <span className="font-semibold text-ink">{ligne.absences}</span>
                        ) : (
                          <span className="text-muted">0</span>
                        )}
                      </Td>
                      <Td className="text-right font-mono text-muted tabular">{ligne.absencesJustifiees}</Td>
                      <Td className="text-right font-mono text-muted tabular">{ligne.absencesNonJustifiees}</Td>
                      <Td className="text-right font-mono text-muted tabular">{ligne.retards}</Td>
                      <Td className="text-right">
                        <TauxBadge taux={ligne.tauxPresence} />
                      </Td>
                      <Td className="text-right">
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={Eye}
                          onClick={() => setEleveOuvert(ligne)}
                        >
                          Détail
                        </Button>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </>
      )}

      <AbsencesEleveModal
        eleve={eleveOuvert}
        periodeId={periodeId}
        ouvert={eleveOuvert !== null}
        onFermer={() => setEleveOuvert(null)}
        peutSaisir={peutSaisir}
      />
    </div>
  );
}
