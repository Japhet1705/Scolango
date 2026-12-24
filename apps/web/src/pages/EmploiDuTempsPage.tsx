import { useState, type FormEvent } from 'react';
import { CalendarRange, Pencil, Plus, Trash2 } from 'lucide-react';
import { can } from '@scolango/domain';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  useClasses,
  useCreerCreneau,
  useEmploiDuTemps,
  useModifierCreneau,
  useReferentiel,
  useSupprimerCreneau,
} from '@/lib/queries';
import { JOURS_AFFICHES, libelleJour } from '@/lib/format';
import type { ClasseItem, CreerCreneauPayload, CreneauEmploiDuTemps, Referentiel } from '@/lib/types';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Modal,
  Select,
  Skeleton,
  cx,
} from '@/components/ui';

const HEURE_VALIDE = /^([01]\d|2[0-3]):[0-5]\d$/;

function CreneauModal({
  onFermer,
  classes,
  enseignants,
  creneau,
}: {
  onFermer: () => void;
  classes: ClasseItem[];
  enseignants: Referentiel['enseignants'];
  creneau: CreneauEmploiDuTemps | null;
}) {
  const enEdition = creneau !== null;
  const creer = useCreerCreneau();
  const modifier = useModifierCreneau();

  const [classeId, setClasseId] = useState(creneau?.classe.id ?? classes[0]?.id ?? '');
  const [matiereId, setMatiereId] = useState(creneau?.matiere.id ?? '');
  const [enseignantChoisi, setEnseignantChoisi] = useState<string | null>(
    creneau ? (creneau.enseignant?.id ?? '') : null,
  );
  const [jour, setJour] = useState(String(creneau?.jour ?? 1));
  const [heureDebut, setHeureDebut] = useState(creneau?.heureDebut ?? '07:30');
  const [heureFin, setHeureFin] = useState(creneau?.heureFin ?? '09:30');
  const [salle, setSalle] = useState(creneau?.salle ?? '');
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreurGlobale, setErreurGlobale] = useState<string | null>(null);

  const classe = classes.find((c) => c.id === classeId) ?? classes[0];
  const matieres = classe?.matieres ?? [];
  const ligneMatiere = matieres.find((m) => m.matiere.id === matiereId) ?? matieres[0];
  const matiere = ligneMatiere?.matiere;
  const enseignantValeur = enseignantChoisi ?? (ligneMatiere?.enseignant?.id ?? '');

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    const locaux: Record<string, string> = {};
    if (!classe) locaux.classeId = 'Choisissez une classe.';
    if (!matiere) locaux.matiereId = 'Choisissez une matière.';
    if (!HEURE_VALIDE.test(heureDebut)) locaux.heureDebut = 'Heure attendue au format HH:MM.';
    if (!HEURE_VALIDE.test(heureFin)) locaux.heureFin = 'Heure attendue au format HH:MM.';
    if (HEURE_VALIDE.test(heureDebut) && HEURE_VALIDE.test(heureFin) && heureDebut >= heureFin) {
      locaux.heureFin = 'L’heure de fin doit suivre l’heure de début.';
    }
    setErreurs(locaux);
    setErreurGlobale(null);
    if (Object.keys(locaux).length > 0 || !classe || !matiere) return;

    const payload: CreerCreneauPayload = {
      classeId: classe.id,
      matiereId: matiere.id,
      enseignantId: enseignantValeur || null,
      jour: Number(jour),
      heureDebut,
      heureFin,
      salle: salle.trim() || null,
    };
    try {
      if (creneau) await modifier.mutateAsync({ id: creneau.id, ...payload });
      else await creer.mutateAsync(payload);
      onFermer();
    } catch (err) {
      if (err instanceof ApiError) {
        setErreurGlobale(err.message);
        if (Array.isArray(err.details)) {
          const champs: Record<string, string> = {};
          for (const detail of err.details as Array<{ path?: string | null; message?: string }>) {
            if (detail.path) champs[detail.path.split('.').pop() ?? detail.path] = detail.message ?? 'Valeur invalide.';
          }
          setErreurs(champs);
        }
      } else {
        setErreurGlobale('Enregistrement impossible. Réessayez.');
      }
    }
  }

  return (
    <Modal
      ouvert
      onFermer={onFermer}
      large
      titre={enEdition ? 'Modifier le créneau' : 'Nouveau créneau'}
      description={
        enEdition && creneau
          ? `${creneau.matiere.nom} · ${creneau.classe.nom}`
          : 'Les conflits de classe, d’enseignant et de salle sont vérifiés automatiquement.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onFermer}>
            Annuler
          </Button>
          <Button type="submit" form="form-creneau" loading={creer.isPending || modifier.isPending}>
            {enEdition ? 'Enregistrer' : 'Créer le créneau'}
          </Button>
        </>
      }
    >
      <form id="form-creneau" onSubmit={soumettre} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Classe"
            value={classe?.id ?? ''}
            onChange={(evenement) => {
              setClasseId(evenement.target.value);
              setMatiereId('');
              setEnseignantChoisi(null);
            }}
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </Select>
          <div>
            <Select
              label="Matière"
              value={matiere?.id ?? ''}
              onChange={(evenement) => {
                setMatiereId(evenement.target.value);
                setEnseignantChoisi(null);
              }}
              disabled={matieres.length === 0}
            >
              {matieres.length === 0 ? <option value="">Aucune matière</option> : null}
              {matieres.map((m) => (
                <option key={m.id} value={m.matiere.id}>
                  {m.matiere.nom} (coef. {m.coefficient})
                  {m.enseignant ? ` — ${m.enseignant.prenom} ${m.enseignant.nom}` : ''}
                </option>
              ))}
            </Select>
            {erreurs.matiereId ? <p className="mt-1 text-[12.5px] text-red">{erreurs.matiereId}</p> : null}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Enseignant"
            value={enseignantValeur}
            onChange={(evenement) => setEnseignantChoisi(evenement.target.value)}
          >
            <option value="">Aucun enseignant</option>
            {enseignants.map((enseignant) => (
              <option key={enseignant.id} value={enseignant.id}>
                {enseignant.prenom} {enseignant.nom}
                {enseignant.specialite ? ` — ${enseignant.specialite}` : ''}
              </option>
            ))}
          </Select>
          <Select label="Jour" value={jour} onChange={(evenement) => setJour(evenement.target.value)}>
            {JOURS_AFFICHES.map((j) => (
              <option key={j} value={j}>
                {libelleJour(j)}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            label="Heure de début"
            type="time"
            value={heureDebut}
            onChange={(evenement) => setHeureDebut(evenement.target.value)}
            error={erreurs.heureDebut}
          />
          <Input
            label="Heure de fin"
            type="time"
            value={heureFin}
            onChange={(evenement) => setHeureFin(evenement.target.value)}
            error={erreurs.heureFin}
          />
          <Input
            label="Salle (facultative)"
            value={salle}
            onChange={(evenement) => setSalle(evenement.target.value)}
            placeholder="Salle 101"
            maxLength={40}
            error={erreurs.salle}
          />
        </div>

        {erreurGlobale ? <Alert>{erreurGlobale}</Alert> : null}
      </form>
    </Modal>
  );
}

export function EmploiDuTempsPage() {
  const { auth } = useAuth();
  const user = auth.status === 'auth' ? auth.user : null;
  const estEleve = user?.role === 'eleve';
  const peutEcrire = user ? can(user.role, 'emploi_du_temps.ecrire') : false;

  const classes = useClasses();
  const referentiel = useReferentiel();
  const [mode, setMode] = useState<'classe' | 'enseignant'>('classe');
  const [classeChoisie, setClasseChoisie] = useState<string | null>(null);
  const [enseignantChoisi, setEnseignantChoisi] = useState<string | null>(null);
  const [creneauModal, setCreneauModal] = useState<{ creneau: CreneauEmploiDuTemps | null } | null>(null);
  const [aSupprimer, setASupprimer] = useState<CreneauEmploiDuTemps | null>(null);
  const [erreurSuppression, setErreurSuppression] = useState<string | null>(null);
  const supprimer = useSupprimerCreneau();

  const listeClasses = classes.data?.data ?? [];
  const enseignants = referentiel.data?.enseignants ?? [];
  const classe = listeClasses.find((c) => c.id === classeChoisie) ?? listeClasses[0];
  const enseignant = enseignants.find((e) => e.id === enseignantChoisi) ?? enseignants[0];

  const parametres = estEleve
    ? {}
    : mode === 'classe'
      ? classe
        ? { classeId: classe.id }
        : null
      : enseignant
        ? { enseignantId: enseignant.id }
        : null;
  const grille = useEmploiDuTemps(parametres);

  if (auth.status !== 'auth') return null;

  async function confirmerSuppression() {
    if (!aSupprimer) return;
    setErreurSuppression(null);
    try {
      await supprimer.mutateAsync(aSupprimer.id);
      setASupprimer(null);
    } catch (err) {
      setErreurSuppression(err instanceof ApiError ? err.message : 'Suppression impossible. Réessayez.');
    }
  }

  const data = grille.data;
  const creneaux = data?.data ?? [];
  const joursAffiches = JOURS_AFFICHES.filter((j) => j <= 5 || creneaux.some((c) => c.jour === j));
  const titre = estEleve
    ? data?.classe
      ? `Emploi du temps — ${data.classe.nom}`
      : 'Mon emploi du temps'
    : mode === 'classe'
      ? classe
        ? `Emploi du temps — ${classe.nom}`
        : 'Emploi du temps'
      : enseignant
        ? `Emploi du temps — ${enseignant.prenom} ${enseignant.nom}`
        : 'Emploi du temps';

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="font-mono text-[10.5px] tracking-[0.14em] text-accent uppercase">Vie scolaire</p>
          <h1 className="mt-1 text-[25px] leading-tight font-semibold tracking-[-0.02em] text-ink sm:text-[28px]">
            Emploi du temps
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] text-muted">
            {data
              ? `${titre} · ${creneaux.length} créneau${creneaux.length > 1 ? 'x' : ''} par semaine.`
              : 'Chargement de l’emploi du temps…'}
          </p>
        </div>
        {peutEcrire ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button icon={Plus} onClick={() => setCreneauModal({ creneau: null })}>
              Nouveau créneau
            </Button>
          </div>
        ) : null}
      </div>

      <div className="space-y-4">
        <Card padded={false}>
          <div className="flex flex-wrap items-end gap-3 p-4">
            {!estEleve ? (
              <div
                role="tablist"
                aria-label="Mode d’affichage"
                className="inline-flex gap-1 rounded-lg border border-line bg-paper p-1"
              >
                {(['classe', 'enseignant'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={mode === m}
                    onClick={() => setMode(m)}
                    className={cx(
                      'rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors',
                      mode === m
                        ? 'bg-accent-soft text-accent'
                        : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
                    )}
                  >
                    {m === 'classe' ? 'Par classe' : 'Par enseignant'}
                  </button>
                ))}
              </div>
            ) : null}
            {!estEleve ? (
              <div className="w-full max-w-xs">
                {mode === 'classe' ? (
                  <Select
                    label="Classe"
                    value={classe?.id ?? ''}
                    onChange={(evenement) => setClasseChoisie(evenement.target.value)}
                  >
                    {listeClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nom} · {c.effectif} élève{c.effectif > 1 ? 's' : ''}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Select
                    label="Enseignant"
                    value={enseignant?.id ?? ''}
                    onChange={(evenement) => setEnseignantChoisi(evenement.target.value)}
                  >
                    {enseignants.map((ens) => (
                      <option key={ens.id} value={ens.id}>
                        {ens.prenom} {ens.nom}
                        {ens.specialite ? ` — ${ens.specialite}` : ''}
                      </option>
                    ))}
                  </Select>
                )}
              </div>
            ) : null}
          </div>
        </Card>

        {grille.isError ? (
          <Card>
            <ErrorState
              message={grille.error instanceof ApiError ? grille.error.message : 'Emploi du temps indisponible.'}
              onRetry={() => void grille.refetch()}
            />
          </Card>
        ) : grille.isLoading || !data || (classes.isLoading && !estEleve) ? (
          <div className="flex flex-wrap gap-3" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-64 min-w-[210px] flex-1" />
            ))}
          </div>
        ) : data.classe === null && data.enseignant === null ? (
          <Card>
            <EmptyState
              icon={CalendarRange}
              title="Aucun emploi du temps"
              description={
                estEleve
                  ? 'Aucune classe n’est associée à votre compte pour l’année en cours.'
                  : 'Choisissez une classe ou un enseignant pour afficher son emploi du temps.'
              }
            />
          </Card>
        ) : creneaux.length === 0 ? (
          <Card>
            <EmptyState
              icon={CalendarRange}
              title="Aucun créneau planifié"
              description={
                peutEcrire
                  ? 'Ajoutez un premier créneau pour construire l’emploi du temps de la semaine.'
                  : 'Aucun cours n’est encore planifié.'
              }
              action={
                peutEcrire ? (
                  <Button icon={Plus} onClick={() => setCreneauModal({ creneau: null })}>
                    Nouveau créneau
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <div className="flex flex-wrap gap-3">
            {joursAffiches.map((jour) => {
              const duJour = creneaux.filter((c) => c.jour === jour);
              return (
                <div
                  key={jour}
                  className="min-w-[210px] flex-1 overflow-hidden rounded-lg border border-line bg-surface"
                >
                  <div className="flex items-center justify-between border-b border-line bg-paper px-3 py-2">
                    <p className="text-[12.5px] font-semibold text-ink">{libelleJour(jour)}</p>
                    <span className="font-mono text-[10.5px] text-muted">
                      {duJour.length} cours
                    </span>
                  </div>
                  <div className="space-y-2 p-2.5">
                    {duJour.length === 0 ? (
                      <p className="px-1 py-6 text-center text-[12px] text-muted">Aucun cours</p>
                    ) : (
                      duJour.map((c) => (
                        <div key={c.id} className="rounded-md border border-line bg-paper px-3 py-2.5">
                          <p className="font-mono text-[11px] font-medium text-accent tabular">
                            {c.heureDebut} – {c.heureFin}
                          </p>
                          <p className="mt-1 text-[13px] leading-snug font-medium text-ink">
                            {c.matiere.nom}
                          </p>
                          <p className="mt-0.5 text-[11.5px] text-muted">
                            {mode === 'enseignant'
                              ? c.classe.nom
                              : c.enseignant
                                ? `${c.enseignant.prenom} ${c.enseignant.nom}`
                                : 'Sans enseignant'}
                          </p>
                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <span className="text-[11px] text-muted">{c.salle ?? ''}</span>
                            {peutEcrire ? (
                              <span className="flex items-center">
                                <IconButton
                                  label={`Modifier le créneau de ${libelleJour(c.jour)} ${c.heureDebut}`}
                                  icon={Pencil}
                                  className="h-7 w-7"
                                  onClick={() => setCreneauModal({ creneau: c })}
                                />
                                <IconButton
                                  label={`Supprimer le créneau de ${libelleJour(c.jour)} ${c.heureDebut}`}
                                  icon={Trash2}
                                  className="h-7 w-7"
                                  onClick={() => {
                                    setErreurSuppression(null);
                                    setASupprimer(c);
                                  }}
                                />
                              </span>
                            ) : null}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {creneauModal ? (
        <CreneauModal
          onFermer={() => setCreneauModal(null)}
          classes={listeClasses}
          enseignants={enseignants}
          creneau={creneauModal.creneau}
        />
      ) : null}

      <Modal
        ouvert={aSupprimer !== null}
        onFermer={() => setASupprimer(null)}
        titre="Supprimer ce créneau ?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setASupprimer(null)}>
              Annuler
            </Button>
            <Button
              variant="danger"
              icon={Trash2}
              loading={supprimer.isPending}
              onClick={() => void confirmerSuppression()}
            >
              Supprimer
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-ink-2">
          {aSupprimer
            ? `Le cours de ${aSupprimer.matiere.nom} (${aSupprimer.classe.nom}) du ${libelleJour(aSupprimer.jour)} ${aSupprimer.heureDebut}–${aSupprimer.heureFin} sera retiré de l’emploi du temps. Les présences déjà enregistrées sur ce créneau sont conservées et rattachées à la journée.`
            : ''}
        </p>
        {erreurSuppression ? (
          <div className="mt-3">
            <Alert>{erreurSuppression}</Alert>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
