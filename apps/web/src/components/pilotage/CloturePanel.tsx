import { useEffect, useMemo, useState } from 'react';
import { Archive, CheckCircle2, Loader2, Lock } from 'lucide-react';
import {
  DECISIONS,
  LIBELLES_DECISION,
  classeSuivanteProposee,
  propositionReinscription,
  type ClasseRef,
  type Decision,
} from '@scolango/domain';
import { ApiError } from '@/lib/api';
import { useApercuCloture, useCloturerAnnee } from '@/lib/queries';
import { formatDate, formatDecimal, nomComplet } from '@/lib/format';
import type { ApercuEleveCloture, ClotureResultat } from '@/lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  StatCard,
  Table,
  Td,
  Th,
} from '@/components/ui';

interface DecisionEleve {
  decision: Decision | null;
  reinscrire: boolean;
  classeCibleId: string | null;
}

interface AnneeSuivanteForm {
  libelle: string;
  dateDebut: string;
  dateFin: string;
}

export function CloturePanel({
  peutCloturer,
  onNaviguer,
}: {
  peutCloturer: boolean;
  onNaviguer?: (onglet: 'statistiques' | 'archives') => void;
}) {
  const apercu = useApercuCloture(peutCloturer);
  const cloturer = useCloturerAnnee();

  const [initialisee, setInitialisee] = useState<string | null>(null);
  const [anneeSuivante, setAnneeSuivante] = useState<AnneeSuivanteForm>({ libelle: '', dateDebut: '', dateFin: '' });
  const [decisions, setDecisions] = useState<Record<string, DecisionEleve>>({});
  const [confirmation, setConfirmation] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [resultat, setResultat] = useState<ClotureResultat | null>(null);

  useEffect(() => {
    if (!apercu.data || initialisee === apercu.data.annee.id) return;
    setInitialisee(apercu.data.annee.id);
    setAnneeSuivante({ ...apercu.data.anneeSuivante });
    setDecisions(
      Object.fromEntries(
        apercu.data.eleves.map((eleve) => [
          eleve.inscriptionId,
          {
            decision: eleve.decisionProposee,
            reinscrire: eleve.reinscrire,
            classeCibleId: eleve.classeCibleId,
          },
        ]),
      ),
    );
    setErreur(null);
  }, [apercu.data, initialisee]);

  const donnees = apercu.data;

  const refs = useMemo<ClasseRef[]>(
    () =>
      (donnees?.classesSuivantes ?? []).map((classe) => ({
        id: classe.sourceId,
        nom: classe.nom,
        niveauOrdre: classe.ordre,
        serieId: classe.serieId,
      })),
    [donnees],
  );

  if (!peutCloturer) {
    return (
      <Card>
        <EmptyState
          icon={Lock}
          title="Clôture réservée à la direction"
          description="Seuls les rôles administrateur et directeur peuvent clôturer l’année scolaire."
        />
      </Card>
    );
  }

  if (resultat) {
    return (
      <div className="space-y-4">
        <Card>
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-ok-soft text-ok">
              <CheckCircle2 size={22} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">
                Année {resultat.anneeCloturee.libelle} clôturée
              </h2>
              <p className="mt-1 text-[13px] text-muted">
                L’année {resultat.anneeSuivante.libelle} est désormais active ({formatDate(resultat.anneeSuivante.dateDebut)} →{' '}
                {formatDate(resultat.anneeSuivante.dateFin)}). Les classes, matières, frais et échéances ont été dupliqués
                avec des dates décalées d’un an ; aucune donnée de l’année clôturée n’a été supprimée.
              </p>
            </div>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Élèves réinscrits" value={resultat.reinscrits} hint={`sur ${resultat.reinscrits + resultat.nonReinscrits} élèves actifs`} />
            <StatCard label="Non réinscrits" value={resultat.nonReinscrits} hint="sortis, diplômés ou en attente" />
            <StatCard label="Classes dupliquées" value={resultat.classesClonnees} hint="matières, frais et échéances inclus" />
            <StatCard label="Périodes créées" value={resultat.periodesCreees} hint="dates décalées d’un an" />
          </div>
        </Card>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={Archive} onClick={() => onNaviguer?.('archives')}>
            Consulter les archives
          </Button>
          <Button variant="secondary" onClick={() => onNaviguer?.('statistiques')}>
            Statistiques de la nouvelle année
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setResultat(null);
              setInitialisee(null);
              void apercu.refetch();
            }}
          >
            Nouvelle clôture
          </Button>
        </div>
      </div>
    );
  }

  if (apercu.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Préparation de la clôture">
        <Skeleton className="h-20" />
        <Skeleton className="h-28" />
        <Skeleton className="h-96" />
      </div>
    );
  }
  if (apercu.isError || !donnees) {
    const message =
      apercu.error instanceof ApiError ? apercu.error.message : 'Impossible de préparer la clôture de l’année.';
    return (
      <Card>
        <ErrorState message={message} onRetry={() => void apercu.refetch()} />
      </Card>
    );
  }

  const eleves = donnees.eleves;
  const decisionDe = (eleve: ApercuEleveCloture): DecisionEleve =>
    decisions[eleve.inscriptionId] ?? {
      decision: eleve.decisionProposee,
      reinscrire: eleve.reinscrire,
      classeCibleId: eleve.classeCibleId,
    };

  const appliquerDecision = (eleve: ApercuEleveCloture, decision: Decision | null) => {
    const ref = refs.find((r) => r.id === eleve.classe.id);
    const suivante = ref ? classeSuivanteProposee(ref, refs) : null;
    const proposition = propositionReinscription(decision, eleve.classe.id, suivante?.id ?? null);
    setDecisions((precedent) => ({
      ...precedent,
      [eleve.inscriptionId]: { decision, ...proposition },
    }));
  };

  const choisirCible = (eleve: ApercuEleveCloture, valeur: string) => {
    setDecisions((precedent) => ({
      ...precedent,
      [eleve.inscriptionId]:
        valeur === '__sortie__'
          ? { ...decisionDe(eleve), reinscrire: false, classeCibleId: null }
          : { ...decisionDe(eleve), reinscrire: true, classeCibleId: valeur },
    }));
  };

  const reinscrits = eleves.filter((eleve) => decisionDe(eleve).reinscrire).length;
  const nonReinscrits = eleves.length - reinscrits;
  const manuelles = eleves.filter((eleve) => decisionDe(eleve).decision === null).length;
  const aPlacer = eleves.filter((eleve) => {
    const d = decisionDe(eleve);
    return d.reinscrire && !d.classeCibleId;
  }).length;
  const datesInvalides = !anneeSuivante.dateDebut || !anneeSuivante.dateFin || anneeSuivante.dateFin <= anneeSuivante.dateDebut;
  const libelleInvalide = anneeSuivante.libelle.trim().length < 4;
  const peutSoumettre = !datesInvalides && !libelleInvalide && aPlacer === 0 && !cloturer.isPending;

  const reponses = DECISIONS.map((decision) => ({
    decision,
    nombre: eleves.filter((eleve) => decisionDe(eleve).decision === decision).length,
  }));

  const confirmer = async () => {
    setErreur(null);
    try {
      const resultatCloture = await cloturer.mutateAsync({
        anneeSuivante: {
          libelle: anneeSuivante.libelle.trim(),
          dateDebut: anneeSuivante.dateDebut,
          dateFin: anneeSuivante.dateFin,
        },
        eleves: donnees.eleves.map((eleve) => {
          const d = decisionDe(eleve);
          return {
            inscriptionId: eleve.inscriptionId,
            decision: d.decision,
            reinscrire: d.reinscrire,
            classeCibleId: d.reinscrire ? d.classeCibleId : null,
          };
        }),
      });
      setConfirmation(false);
      setResultat(resultatCloture);
      setInitialisee(null);
    } catch (error) {
      setErreur(error instanceof ApiError ? error.message : 'La clôture a échoué. Aucune donnée n’a été modifiée.');
    }
  };

  const nomClasse = (sourceId: string | null) =>
    donnees.classesSuivantes.find((classe) => classe.sourceId === sourceId)?.nom ?? '—';

  return (
    <div className="space-y-4">
      <Alert tone="warn">
        <strong>Opération transactionnelle et définitive.</strong> L’année {donnees.annee.libelle} sera archivée sans
        aucune suppression ; l’année suivante sera créée et activée avec ses classes, matières, frais, échéances et
        périodes (dates +1 an), puis les élèves seront réinscrits selon les décisions ci-dessous (modifiables élève par
        élève avant validation).
      </Alert>

      <Card
        title="Année suivante"
        description={
          donnees.periodes.length > 0
            ? `Périodes clonées : ${donnees.periodes
                .map((p) => `${p.nom}${p.dateDebut ? ` (${formatDate(p.dateDebut)} → ${p.dateFin ? formatDate(p.dateFin) : '…'})` : ''}`)
                .join(' · ')}`
            : 'Aucune période à cloner depuis l’année en cours.'
        }
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            label="Libellé"
            value={anneeSuivante.libelle}
            onChange={(evenement) => setAnneeSuivante((p) => ({ ...p, libelle: evenement.target.value }))}
            error={libelleInvalide ? '4 caractères au minimum.' : undefined}
          />
          <Input
            label="Date de début"
            type="date"
            value={anneeSuivante.dateDebut}
            onChange={(evenement) => setAnneeSuivante((p) => ({ ...p, dateDebut: evenement.target.value }))}
          />
          <Input
            label="Date de fin"
            type="date"
            value={anneeSuivante.dateFin}
            onChange={(evenement) => setAnneeSuivante((p) => ({ ...p, dateFin: evenement.target.value }))}
            error={datesInvalides ? 'La fin doit suivre le début.' : undefined}
          />
        </div>
      </Card>

      <Card
        title="Décisions de fin d’année et réinscriptions"
        description="Décisions proposées d’après la moyenne annuelle (seuils par défaut : 10 / 8 / 7) — ajustez la décision et la classe d’accueil élève par élève."
        padded={false}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="ok">{reinscrits} réinscrit{reinscrits > 1 ? 's' : ''}</Badge>
            <Badge tone="neutral">{nonReinscrits} non réinscrit{nonReinscrits > 1 ? 's' : ''}</Badge>
            <Badge tone={manuelles > 0 ? 'warn' : 'neutral'}>{manuelles} décision{manuelles > 1 ? 's' : ''} manuelle{manuelles > 1 ? 's' : ''}</Badge>
          </div>
        }
      >
        {eleves.length === 0 ? (
          <EmptyState
            icon={Archive}
            title="Aucun élève actif"
            description="Cette année ne compte aucun élève inscrit actif : la clôture ne créera aucune réinscription."
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Élève</Th>
                <Th>Classe actuelle</Th>
                <Th className="text-right">Moyenne annuelle</Th>
                <Th>Décision</Th>
                <Th>Classe de l’année suivante</Th>
              </tr>
            </thead>
            <tbody>
              {eleves.map((eleve) => {
                const d = decisionDe(eleve);
                return (
                  <tr key={eleve.inscriptionId}>
                    <Td>
                      <span className="font-medium text-ink">{nomComplet(eleve)}</span>
                      <div className="font-mono text-[11px] text-muted">{eleve.matricule}</div>
                    </Td>
                    <Td>
                      <Badge tone="accent">{eleve.classe.nom}</Badge>
                    </Td>
                    <Td className="text-right tabular-nums">
                      {eleve.moyenneAnnuelle === null ? (
                        <span className="text-[12px] text-muted">Aucune note</span>
                      ) : (
                        <span className="font-medium">{formatDecimal(eleve.moyenneAnnuelle, 2)}</span>
                      )}
                    </Td>
                    <Td>
                      <Select
                        aria-label={`Décision pour ${nomComplet(eleve)}`}
                        className="h-8 min-w-[11rem]"
                        value={d.decision ?? ''}
                        onChange={(evenement) =>
                          appliquerDecision(eleve, evenement.target.value === '' ? null : (evenement.target.value as Decision))
                        }
                      >
                        <option value="">Manuelle (—)</option>
                        {DECISIONS.map((decision) => (
                          <option key={decision} value={decision}>
                            {LIBELLES_DECISION[decision]}
                          </option>
                        ))}
                      </Select>
                    </Td>
                    <Td>
                      <Select
                        aria-label={`Réinscription de ${nomComplet(eleve)}`}
                        className="h-8 min-w-[11rem]"
                        value={d.reinscrire && d.classeCibleId ? d.classeCibleId : '__sortie__'}
                        onChange={(evenement) => choisirCible(eleve, evenement.target.value)}
                      >
                        <option value="__sortie__">Ne pas réinscrire</option>
                        {donnees.classesSuivantes.map((classe) => (
                          <option key={classe.sourceId} value={classe.sourceId}>
                            {classe.nom}
                            {classe.serie ? ` · série ${classe.serie}` : ''}
                          </option>
                        ))}
                      </Select>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[13px] text-ink-2">
            <p className="font-medium text-ink">
              {reinscrits} élève{reinscrits > 1 ? 's' : ''} réinscrit{reinscrits > 1 ? 's' : ''} en {anneeSuivante.libelle || '…'} ·{' '}
              {nonReinscrits} non réinscrit{nonReinscrits > 1 ? 's' : ''}
            </p>
            <p className="mt-0.5 text-[12px] text-muted">
              {reponses.map((r) => `${LIBELLES_DECISION[r.decision]} : ${r.nombre}`).join(' · ')}
              {aPlacer > 0 ? ` · ${aPlacer} élève(s) sans classe d’accueil` : ''}
            </p>
          </div>
          <Button
            icon={Archive}
            disabled={!peutSoumettre}
            onClick={() => {
              setErreur(null);
              setConfirmation(true);
            }}
          >
            Clôturer l’année {donnees.annee.libelle}
          </Button>
        </div>
      </Card>

      <Modal
        ouvert={confirmation}
        onFermer={() => {
          if (!cloturer.isPending) setConfirmation(false);
        }}
        titre={`Clôturer l’année ${donnees.annee.libelle} ?`}
        description="Relisez le récapitulatif : la clôture s’exécute en une seule transaction."
        large
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={cloturer.isPending} onClick={() => setConfirmation(false)}>
              Annuler
            </Button>
            <Button
              icon={cloturer.isPending ? Loader2 : Archive}
              disabled={cloturer.isPending}
              onClick={() => void confirmer()}
            >
              {cloturer.isPending ? 'Clôture en cours…' : 'Confirmer la clôture'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-[13.5px] text-ink-2">
          {erreur ? <Alert>{erreur}</Alert> : null}
          <ul className="space-y-1.5">
            <li>
              • L’année <strong className="text-ink">{donnees.annee.libelle}</strong> est archivée (clôturée le{' '}
              {formatDate(new Date())}) : inscriptions, notes, présences, frais et paiements conservés.
            </li>
            <li>
              • L’année <strong className="text-ink">{anneeSuivante.libelle.trim() || '…'}</strong> est créée et activée
              du {anneeSuivante.dateDebut ? formatDate(anneeSuivante.dateDebut) : '…'} au{' '}
              {anneeSuivante.dateFin ? formatDate(anneeSuivante.dateFin) : '…'}.
            </li>
            <li>
              • {donnees.classesSuivantes.length} classe{donnees.classesSuivantes.length > 1 ? 's' : ''} dupliquée
              {donnees.classesSuivantes.length > 1 ? 's' : ''} avec matières, frais et échéances (+1 an) ·{' '}
              {donnees.periodes.length} période{donnees.periodes.length > 1 ? 's' : ''} créée
              {donnees.periodes.length > 1 ? 's' : ''}.
            </li>
            <li>
              • <strong className="text-ink">{reinscrits}</strong> élève{reinscrits > 1 ? 's' : ''} réinscrit
              {reinscrits > 1 ? 's' : ''} :{' '}
              {Object.entries(
                donnees.eleves
                  .filter((eleve) => decisionDe(eleve).reinscrire)
                  .reduce<Record<string, number>>((acc, eleve) => {
                    const cible = nomClasse(decisionDe(eleve).classeCibleId);
                    acc[cible] = (acc[cible] ?? 0) + 1;
                    return acc;
                  }, {}),
              )
                .map(([classe, nombre]) => `${nombre} en ${classe}`)
                .join(' · ') || 'aucun'}
              .
            </li>
            <li>
              • <strong className="text-ink">{nonReinscrits}</strong> élève{nonReinscrits > 1 ? 's' : ''} non réinscrit
              {nonReinscrits > 1 ? 's' : ''} · décisions : {reponses.map((r) => `${LIBELLES_DECISION[r.decision]} ${r.nombre}`).join(' · ')}.
            </li>
          </ul>
        </div>
      </Modal>
    </div>
  );
}
