import { useState, type FormEvent } from 'react';
import { Pencil, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { ApiError } from '@/lib/api';
import {
  useCreerDiscipline,
  useDiscipline,
  useEleves,
  useModifierDiscipline,
  useSupprimerDiscipline,
} from '@/lib/queries';
import {
  dateLocaleIso,
  formatDate,
  libelleTypeDiscipline,
  nomComplet,
} from '@/lib/format';
import type {
  AuthUser,
  ClasseItem,
  DisciplineItem,
  TypeEvenementDiscipline,
} from '@/lib/types';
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
  type Tonalite,
} from '@/components/ui';

const TYPES_DISCIPLINE: TypeEvenementDiscipline[] = ['avertissement', 'blame', 'exclusion', 'autre'];

const TONS_DISCIPLINE: Record<TypeEvenementDiscipline, Tonalite> = {
  avertissement: 'warn',
  blame: 'warn',
  exclusion: 'danger',
  autre: 'neutral',
};

function EvenementModal({
  onFermer,
  classes,
  evenement,
}: {
  onFermer: () => void;
  classes: ClasseItem[];
  evenement: DisciplineItem | null;
}) {
  const enEdition = evenement !== null;
  const creer = useCreerDiscipline();
  const modifier = useModifierDiscipline();

  const [classeEleveId, setClasseEleveId] = useState(classes[0]?.id ?? '');
  const [eleveId, setEleveId] = useState('');
  const [date, setDate] = useState(evenement?.date ?? dateLocaleIso());
  const [type, setType] = useState<TypeEvenementDiscipline>(evenement?.type ?? 'avertissement');
  const [motif, setMotif] = useState(evenement?.motif ?? '');
  const [sanction, setSanction] = useState(evenement?.sanction ?? '');
  const [dureeJours, setDureeJours] = useState(
    evenement?.dureeJours !== null && evenement?.dureeJours !== undefined ? String(evenement.dureeJours) : '',
  );
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreurGlobale, setErreurGlobale] = useState<string | null>(null);

  const eleves = useEleves({ page: 1, pageSize: 100, classeId: enEdition ? undefined : classeEleveId || undefined });

  async function soumettre(evenementForm: FormEvent) {
    evenementForm.preventDefault();
    const locaux: Record<string, string> = {};
    if (!enEdition && !eleveId) locaux.eleveId = 'Choisissez un élève.';
    if (motif.trim().length < 3) locaux.motif = 'Le motif est requis (3 caractères minimum).';
    if (!date) locaux.date = 'La date est requise.';
    let duree: number | null = null;
    if (dureeJours.trim() !== '') {
      const nombre = Number(dureeJours);
      if (!Number.isInteger(nombre) || nombre < 0 || nombre > 60) {
        locaux.dureeJours = 'Durée entière entre 0 et 60 jours.';
      } else {
        duree = nombre;
      }
    }
    setErreurs(locaux);
    setErreurGlobale(null);
    if (Object.keys(locaux).length > 0) return;

    const payload = {
      date,
      type,
      motif: motif.trim(),
      sanction: sanction.trim() || null,
      dureeJours: duree,
    };
    try {
      if (evenement) await modifier.mutateAsync({ id: evenement.id, ...payload });
      else await creer.mutateAsync({ eleveId, ...payload });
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
      titre={enEdition ? 'Modifier l’événement' : 'Nouvel événement de discipline'}
      description={
        enEdition && evenement
          ? `${nomComplet(evenement.eleve)}${evenement.eleve.classe ? ` · ${evenement.eleve.classe.nom}` : ''}`
          : 'Consignez un fait de vie scolaire : avertissement, blâme, exclusion ou autre.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onFermer}>
            Annuler
          </Button>
          <Button type="submit" form="form-discipline" loading={creer.isPending || modifier.isPending}>
            {enEdition ? 'Enregistrer' : 'Consigner l’événement'}
          </Button>
        </>
      }
    >
      <form id="form-discipline" onSubmit={soumettre} noValidate className="space-y-4">
        {!enEdition ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Classe"
              value={classeEleveId}
              onChange={(evenementSelect) => {
                setClasseEleveId(evenementSelect.target.value);
                setEleveId('');
              }}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom} · {c.effectif} élève{c.effectif > 1 ? 's' : ''}
                </option>
              ))}
            </Select>
            <div>
              <Select
                label="Élève"
                value={eleveId}
                onChange={(evenementSelect) => setEleveId(evenementSelect.target.value)}
                disabled={eleves.isLoading}
              >
                <option value="">{eleves.isLoading ? 'Chargement…' : 'Choisir un élève'}</option>
                {(eleves.data?.data ?? []).map((eleve) => (
                  <option key={eleve.id} value={eleve.id}>
                    {eleve.prenom} {eleve.nom} · {eleve.matricule}
                  </option>
                ))}
              </Select>
              {erreurs.eleveId ? <p className="mt-1 text-[12.5px] text-red">{erreurs.eleveId}</p> : null}
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)_130px]">
          <Input
            label="Date"
            type="date"
            value={date}
            onChange={(evenementInput) => setDate(evenementInput.target.value)}
            error={erreurs.date}
          />
          <Select
            label="Type"
            value={type}
            onChange={(evenementSelect) => setType(evenementSelect.target.value as TypeEvenementDiscipline)}
          >
            {TYPES_DISCIPLINE.map((t) => (
              <option key={t} value={t}>
                {libelleTypeDiscipline(t)}
              </option>
            ))}
          </Select>
          <Input
            label="Durée (jours)"
            type="number"
            min={0}
            max={60}
            value={dureeJours}
            onChange={(evenementInput) => setDureeJours(evenementInput.target.value)}
            placeholder="—"
            error={erreurs.dureeJours}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="discipline-motif" className="block text-[13px] font-medium text-ink-2">
            Motif
          </label>
          <textarea
            id="discipline-motif"
            value={motif}
            onChange={(evenementTextarea) => setMotif(evenementTextarea.target.value)}
            rows={3}
            maxLength={500}
            placeholder="Décrivez les faits…"
            aria-invalid={erreurs.motif ? true : undefined}
            className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted/70 transition-colors hover:border-ink-2/60 focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
          />
          {erreurs.motif ? <p className="text-[12.5px] text-red">{erreurs.motif}</p> : null}
        </div>

        <Input
          label="Sanction (facultative)"
          value={sanction}
          onChange={(evenementInput) => setSanction(evenementInput.target.value)}
          placeholder="Travail supplémentaire, exclusion temporaire…"
          error={erreurs.sanction}
          maxLength={200}
        />

        {erreurGlobale ? <Alert>{erreurGlobale}</Alert> : null}
      </form>
    </Modal>
  );
}

export function DisciplinePanel({
  classes,
  user,
  peutSaisir,
}: {
  classes: ClasseItem[];
  user: AuthUser;
  peutSaisir: boolean;
}) {
  const [classeFiltre, setClasseFiltre] = useState('');
  const [page, setPage] = useState(1);
  const [formulaire, setFormulaire] = useState<{ evenement: DisciplineItem | null } | null>(null);
  const [aSupprimer, setASupprimer] = useState<DisciplineItem | null>(null);
  const [erreurSuppression, setErreurSuppression] = useState<string | null>(null);

  const liste = useDiscipline({ page, pageSize: 20, classeId: classeFiltre || undefined });
  const supprimer = useSupprimerDiscipline();

  const nomUtilisateur = `${user.prenom} ${user.nom}`;
  const estEnseignant = user.role === 'enseignant';
  const peutModifier = (evenement: DisciplineItem) =>
    peutSaisir && (!estEnseignant || evenement.saisiPar === nomUtilisateur);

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

  const data = liste.data;
  const evenements = data?.data ?? [];

  return (
    <div className="space-y-4">
      <Card padded={false}>
        <div className="flex flex-wrap items-end justify-between gap-3 p-4">
          <div className="w-full max-w-xs">
            <Select
              label="Classe"
              value={classeFiltre}
              onChange={(evenement) => {
                setClasseFiltre(evenement.target.value);
                setPage(1);
              }}
            >
              <option value="">Toutes les classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                </option>
              ))}
            </Select>
          </div>
          {peutSaisir ? (
            <Button icon={Plus} onClick={() => setFormulaire({ evenement: null })}>
              Nouvel événement
            </Button>
          ) : null}
        </div>
      </Card>

      <Card padded={false}>
        {liste.isError ? (
          <ErrorState
            message={liste.error instanceof ApiError ? liste.error.message : 'Événements indisponibles.'}
            onRetry={() => void liste.refetch()}
          />
        ) : liste.isLoading || !data ? (
          <div className="space-y-3 p-5" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-9" />
            ))}
          </div>
        ) : evenements.length === 0 ? (
          <EmptyState
            icon={ShieldAlert}
            title="Aucun événement de discipline"
            description={
              classeFiltre
                ? 'Aucun fait de vie scolaire n’est consigné pour cette classe.'
                : 'Les avertissements, blâmes et exclusions consignés apparaîtront ici.'
            }
            action={
              peutSaisir ? (
                <Button icon={Plus} onClick={() => setFormulaire({ evenement: null })}>
                  Nouvel événement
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
                  <Th>Élève</Th>
                  <Th>Type</Th>
                  <Th>Motif</Th>
                  <Th className="hidden lg:table-cell">Sanction</Th>
                  <Th className="hidden xl:table-cell">Saisi par</Th>
                  {peutSaisir ? <Th className="text-right">Actions</Th> : null}
                </tr>
              </thead>
              <tbody>
                {evenements.map((evenement) => (
                  <tr key={evenement.id} className="transition-colors hover:bg-surface-2/40">
                    <Td className="whitespace-nowrap">{formatDate(evenement.date)}</Td>
                    <Td>
                      <p className="font-medium text-ink">{nomComplet(evenement.eleve)}</p>
                      <p className="text-[11.5px] text-muted">
                        {evenement.eleve.classe?.nom ?? 'Sans classe'} ·{' '}
                        <span className="font-mono">{evenement.eleve.matricule}</span>
                      </p>
                    </Td>
                    <Td>
                      <Badge tone={TONS_DISCIPLINE[evenement.type]}>
                        {libelleTypeDiscipline(evenement.type)}
                      </Badge>
                    </Td>
                    <Td>
                      <p className="max-w-[280px] text-[12.5px] leading-snug text-ink-2" title={evenement.motif}>
                        {evenement.motif}
                      </p>
                    </Td>
                    <Td className="hidden lg:table-cell">
                      <span className="text-[12.5px] text-ink-2">
                        {evenement.sanction ?? '—'}
                        {evenement.dureeJours !== null ? ` (${evenement.dureeJours} j)` : ''}
                      </span>
                    </Td>
                    <Td className="hidden xl:table-cell">
                      <span className="text-[12px] text-muted">{evenement.saisiPar ?? '—'}</span>
                    </Td>
                    {peutSaisir ? (
                      <Td className="text-right whitespace-nowrap">
                        {peutModifier(evenement) ? (
                          <>
                            <IconButton
                              label={`Modifier l’événement du ${formatDate(evenement.date)}`}
                              icon={Pencil}
                              onClick={() => setFormulaire({ evenement })}
                            />
                            <IconButton
                              label={`Supprimer l’événement du ${formatDate(evenement.date)}`}
                              icon={Trash2}
                              onClick={() => {
                                setErreurSuppression(null);
                                setASupprimer(evenement);
                              }}
                            />
                          </>
                        ) : (
                          <span className="text-[11.5px] text-muted">—</span>
                        )}
                      </Td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination
              page={data.pagination.page}
              totalPages={data.pagination.totalPages}
              total={data.pagination.total}
              onChange={setPage}
              unite="événement"
            />
          </>
        )}
      </Card>

      {formulaire ? (
        <EvenementModal
          onFermer={() => setFormulaire(null)}
          classes={classes}
          evenement={formulaire.evenement}
        />
      ) : null}

      <Modal
        ouvert={aSupprimer !== null}
        onFermer={() => setASupprimer(null)}
        titre="Supprimer cet événement ?"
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
            ? `L’événement « ${libelleTypeDiscipline(aSupprimer.type)} » du ${formatDate(aSupprimer.date)} pour ${nomComplet(aSupprimer.eleve)} sera définitivement supprimé du dossier de vie scolaire.`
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
