import { useState, type FormEvent } from 'react';
import { CalendarRange, Lock, LockOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { ApiError } from '@/lib/api';
import {
  useCreerPeriode,
  useModifierPeriode,
  useSupprimerPeriode,
  useVerrouillerPeriode,
} from '@/lib/queries';
import { formatDate, libelleTypePeriode } from '@/lib/format';
import type { CreerPeriodePayload, PeriodeItem, TypePeriode } from '@/lib/types';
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
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';

const TYPES_PERIODE: TypePeriode[] = ['trimestre', 'semestre', 'examen'];

function periodeDeDates(periode: PeriodeItem): string {
  if (periode.dateDebut && periode.dateFin) {
    return `${formatDate(periode.dateDebut)} → ${formatDate(periode.dateFin)}`;
  }
  if (periode.dateDebut) return `à partir du ${formatDate(periode.dateDebut)}`;
  if (periode.dateFin) return `jusqu’au ${formatDate(periode.dateFin)}`;
  return '—';
}

export function PeriodesPanel({
  periodes,
  chargement,
  erreur,
  onRecharger,
}: {
  periodes: PeriodeItem[];
  chargement: boolean;
  erreur: boolean;
  onRecharger: () => void;
}) {
  const creer = useCreerPeriode();
  const modifier = useModifierPeriode();
  const verrouiller = useVerrouillerPeriode();
  const supprimer = useSupprimerPeriode();

  const [formulaireOuvert, setFormulaireOuvert] = useState(false);
  const [enEdition, setEnEdition] = useState<PeriodeItem | null>(null);
  const [nom, setNom] = useState('');
  const [type, setType] = useState<TypePeriode>('trimestre');
  const [ordre, setOrdre] = useState('');
  const [dateDebut, setDateDebut] = useState('');
  const [dateFin, setDateFin] = useState('');
  const [dateLimite, setDateLimite] = useState('');
  const [dateConseil, setDateConseil] = useState('');
  const [coefficient, setCoefficient] = useState('1');
  const [erreursChamps, setErreursChamps] = useState<Record<string, string>>({});
  const [erreurGlobale, setErreurGlobale] = useState<string | null>(null);

  const [aSupprimer, setASupprimer] = useState<PeriodeItem | null>(null);
  const [erreurSuppression, setErreurSuppression] = useState<string | null>(null);
  const [erreurAction, setErreurAction] = useState<string | null>(null);
  const [verrouEnCours, setVerrouEnCours] = useState<string | null>(null);

  function ouvrirCreation() {
    setEnEdition(null);
    setNom('');
    setType('trimestre');
    setOrdre('');
    setDateDebut('');
    setDateFin('');
    setDateLimite('');
    setDateConseil('');
    setCoefficient('1');
    setErreursChamps({});
    setErreurGlobale(null);
    setFormulaireOuvert(true);
  }

  function ouvrirEdition(periode: PeriodeItem) {
    setEnEdition(periode);
    setNom(periode.nom);
    setType(periode.type);
    setOrdre(String(periode.ordre));
    setDateDebut(periode.dateDebut ?? '');
    setDateFin(periode.dateFin ?? '');
    setDateLimite(periode.dateLimiteSaisie ?? '');
    setDateConseil(periode.dateConseil ?? '');
    setCoefficient(String(periode.coefficient));
    setErreursChamps({});
    setErreurGlobale(null);
    setFormulaireOuvert(true);
  }

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    const erreursLocales: Record<string, string> = {};
    if (nom.trim().length < 2) erreursLocales.nom = 'Le nom est requis (2 caractères minimum).';
    const ordreTexte = ordre.trim();
    const ordreNombre = ordreTexte === '' ? undefined : Number(ordreTexte);
    if (ordreNombre !== undefined && (!Number.isInteger(ordreNombre) || ordreNombre < 1 || ordreNombre > 20)) {
      erreursLocales.ordre = 'Rang entier entre 1 et 20.';
    }
    const coefficientNombre = Number(coefficient.trim().replace(',', '.'));
    if (
      coefficient.trim() === '' ||
      Number.isNaN(coefficientNombre) ||
      coefficientNombre < 0.1 ||
      coefficientNombre > 10
    ) {
      erreursLocales.coefficient = 'Coefficient entre 0,1 et 10.';
    }
    if (dateDebut && dateFin && dateFin < dateDebut) {
      erreursLocales.dateFin = 'La date de fin doit suivre la date de début.';
    }
    if (dateDebut && dateLimite && dateLimite < dateDebut) {
      erreursLocales.dateLimiteSaisie = 'La limite de saisie doit suivre le début de la période.';
    }
    setErreursChamps(erreursLocales);
    setErreurGlobale(null);
    if (Object.keys(erreursLocales).length > 0) return;

    const payload: CreerPeriodePayload = {
      nom: nom.trim(),
      type,
      coefficient: coefficientNombre,
      dateDebut: dateDebut || null,
      dateFin: dateFin || null,
      dateLimiteSaisie: dateLimite || null,
      dateConseil: dateConseil || null,
      ...(ordreNombre !== undefined ? { ordre: ordreNombre } : {}),
    };

    try {
      if (enEdition) await modifier.mutateAsync({ id: enEdition.id, ...payload });
      else await creer.mutateAsync(payload);
      setFormulaireOuvert(false);
    } catch (err) {
      if (err instanceof ApiError) {
        setErreurGlobale(err.message);
        if (Array.isArray(err.details)) {
          const champs: Record<string, string> = {};
          for (const detail of err.details as Array<{ path?: string | null; message?: string }>) {
            if (detail.path) champs[detail.path.split('.').pop() ?? detail.path] = detail.message ?? 'Valeur invalide.';
          }
          setErreursChamps(champs);
        }
      } else {
        setErreurGlobale('Enregistrement impossible. Réessayez.');
      }
    }
  }

  async function basculerVerrou(periode: PeriodeItem) {
    setErreurAction(null);
    setVerrouEnCours(periode.id);
    try {
      await verrouiller.mutateAsync({ id: periode.id, verrouillee: !periode.verrouillee });
    } catch (err) {
      setErreurAction(err instanceof ApiError ? err.message : 'Action impossible. Réessayez.');
    } finally {
      setVerrouEnCours(null);
    }
  }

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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted">
          Les périodes structurent la saisie des notes et les bulletins. Verrouillez une période pour
          figer ses notes et appréciations.
        </p>
        <Button icon={Plus} onClick={ouvrirCreation}>
          Nouvelle période
        </Button>
      </div>

      {erreurAction ? <Alert>{erreurAction}</Alert> : null}

      <Card padded={false}>
        {erreur ? (
          <ErrorState onRetry={onRecharger} />
        ) : chargement ? (
          <div className="space-y-3 p-5" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-9" />
            ))}
          </div>
        ) : periodes.length === 0 ? (
          <EmptyState
            icon={CalendarRange}
            title="Aucune période"
            description="Créez les trimestres ou semestres de l’année scolaire active pour saisir des notes."
            action={
              <Button icon={Plus} onClick={ouvrirCreation}>
                Nouvelle période
              </Button>
            }
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th className="w-16">Rang</Th>
                <Th>Période</Th>
                <Th className="hidden md:table-cell">Dates</Th>
                <Th className="hidden lg:table-cell">Limite de saisie</Th>
                <Th className="text-right">Notes</Th>
                <Th>Statut</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {periodes.map((periode) => (
                <tr key={periode.id} className="transition-colors hover:bg-surface-2/40">
                  <Td>
                    <span className="font-mono text-[13px] font-semibold text-ink tabular">
                      {periode.ordre}
                    </span>
                  </Td>
                  <Td>
                    <p className="font-medium text-ink">{periode.nom}</p>
                    <p className="text-[11.5px] text-muted">
                      {libelleTypePeriode(periode.type)} · coefficient {periode.coefficient}
                    </p>
                  </Td>
                  <Td className="hidden md:table-cell">
                    <span className="text-[12.5px] text-ink-2">{periodeDeDates(periode)}</span>
                  </Td>
                  <Td className="hidden lg:table-cell">
                    <span className="text-[12.5px] text-muted">
                      {periode.dateLimiteSaisie ? formatDate(periode.dateLimiteSaisie) : '—'}
                    </span>
                    {periode.dateConseil ? (
                      <p className="text-[11.5px] text-muted">Conseil : {formatDate(periode.dateConseil)}</p>
                    ) : null}
                  </Td>
                  <Td className="text-right">
                    <span className="font-mono text-[12.5px] text-ink-2 tabular">{periode.nbNotes}</span>
                  </Td>
                  <Td>
                    {periode.verrouillee ? (
                      <Badge tone="warn">
                        <Lock size={11} aria-hidden="true" /> Verrouillée
                      </Badge>
                    ) : (
                      <Badge tone="ok">
                        <LockOpen size={11} aria-hidden="true" /> Ouverte
                      </Badge>
                    )}
                  </Td>
                  <Td className="text-right whitespace-nowrap">
                    <IconButton
                      label={periode.verrouillee ? `Déverrouiller ${periode.nom}` : `Verrouiller ${periode.nom}`}
                      icon={periode.verrouillee ? LockOpen : Lock}
                      disabled={verrouEnCours !== null}
                      onClick={() => void basculerVerrou(periode)}
                    />
                    <IconButton label={`Modifier ${periode.nom}`} icon={Pencil} onClick={() => ouvrirEdition(periode)} />
                    <IconButton
                      label={`Supprimer ${periode.nom}`}
                      icon={Trash2}
                      onClick={() => {
                        setErreurSuppression(null);
                        setASupprimer(periode);
                      }}
                    />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Modal
        ouvert={formulaireOuvert}
        onFermer={() => setFormulaireOuvert(false)}
        large
        titre={enEdition ? `Modifier ${enEdition.nom}` : 'Nouvelle période'}
        description="Le rang détermine l’ordre d’affichage (1 = premier trimestre). Sans rang, la période est ajoutée à la fin."
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormulaireOuvert(false)}>
              Annuler
            </Button>
            <Button type="submit" form="form-periode" loading={creer.isPending || modifier.isPending}>
              {enEdition ? 'Enregistrer' : 'Créer la période'}
            </Button>
          </>
        }
      >
        <form id="form-periode" onSubmit={soumettre} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_150px_110px]">
            <Input
              label="Nom"
              value={nom}
              onChange={(evenement) => setNom(evenement.target.value)}
              placeholder="1er trimestre"
              error={erreursChamps.nom}
              maxLength={60}
              autoFocus
            />
            <Select
              label="Type"
              value={type}
              onChange={(evenement) => setType(evenement.target.value as TypePeriode)}
            >
              {TYPES_PERIODE.map((t) => (
                <option key={t} value={t}>
                  {libelleTypePeriode(t)}
                </option>
              ))}
            </Select>
            <Input
              label="Rang"
              type="number"
              min={1}
              max={20}
              value={ordre}
              onChange={(evenement) => setOrdre(evenement.target.value)}
              placeholder="auto"
              error={erreursChamps.ordre}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Début"
              type="date"
              value={dateDebut}
              onChange={(evenement) => setDateDebut(evenement.target.value)}
              error={erreursChamps.dateDebut}
            />
            <Input
              label="Fin"
              type="date"
              value={dateFin}
              onChange={(evenement) => setDateFin(evenement.target.value)}
              error={erreursChamps.dateFin}
            />
            <Input
              label="Limite de saisie"
              type="date"
              value={dateLimite}
              onChange={(evenement) => setDateLimite(evenement.target.value)}
              error={erreursChamps.dateLimiteSaisie}
              hint="Après cette date, la saisie est signalée comme en retard."
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Date du conseil"
              type="date"
              value={dateConseil}
              onChange={(evenement) => setDateConseil(evenement.target.value)}
              error={erreursChamps.dateConseil}
              hint="Imprimée sur le bulletin (séance du conseil de classe)."
            />
          </div>
          <div className="max-w-[180px]">
            <Input
              label="Coefficient"
              type="number"
              min={0.1}
              max={10}
              step={0.1}
              value={coefficient}
              onChange={(evenement) => setCoefficient(evenement.target.value)}
              error={erreursChamps.coefficient}
              hint="Pondération de la période (1 par défaut)."
            />
          </div>
          {erreurGlobale ? <Alert>{erreurGlobale}</Alert> : null}
        </form>
      </Modal>

      <Modal
        ouvert={aSupprimer !== null}
        onFermer={() => setASupprimer(null)}
        titre={`Supprimer ${aSupprimer?.nom ?? 'la période'} ?`}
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
          Cette action est définitive. Une période qui porte déjà des notes ou des appréciations ne peut
          pas être supprimée : verrouillez-la plutôt pour la conserver.
        </p>
        {aSupprimer && aSupprimer.nbNotes > 0 ? (
          <p className="mt-2 text-[12.5px] text-amber">
            Cette période compte actuellement {aSupprimer.nbNotes} note{aSupprimer.nbNotes > 1 ? 's' : ''}.
          </p>
        ) : null}
        {erreurSuppression ? (
          <div className="mt-3">
            <Alert>{erreurSuppression}</Alert>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
