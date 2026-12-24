import { useState } from 'react';
import {
  ClipboardList,
  FileSpreadsheet,
  Lock,
  Save,
  Upload,
  Undo2,
} from 'lucide-react';
import { NOTE_TYPES, modeleCsvImportNotes } from '@scolango/domain';
import { ApiError } from '@/lib/api';
import {
  useEnregistrerNotes,
  useGrilleNotes,
  useImporterNotes,
} from '@/lib/queries';
import {
  formatDate,
  formatDecimal,
  formatNote,
  libelleTypeNote,
} from '@/lib/format';
import type {
  AuthUser,
  ClasseItem,
  GrilleNoteEleve,
  GrilleNotes,
  PeriodeItem,
  RapportImportNotes,
  TypeNote,
} from '@/lib/types';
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
  Table,
  Td,
  Th,
  cx,
} from '@/components/ui';

interface LigneGrille {
  eleve: GrilleNoteEleve;
  brute: string;
  valeur: number | null;
  invalide: boolean;
  modifie: boolean;
}

function analyserSaisie(ligne: GrilleNoteEleve, saisie: string | undefined): LigneGrille {
  const initiale = ligne.note;
  if (saisie === undefined) {
    return {
      eleve: ligne,
      brute: initiale === null ? '' : formatNote(initiale),
      valeur: initiale,
      invalide: false,
      modifie: false,
    };
  }
  const texte = saisie.trim().replace(',', '.');
  if (texte === '') {
    return { eleve: ligne, brute: saisie, valeur: null, invalide: false, modifie: initiale !== null };
  }
  const nombre = Number(texte);
  const bienForme = /^\d{1,2}(\.\d{0,2})?$/.test(texte);
  if (!bienForme || Number.isNaN(nombre) || nombre < 0 || nombre > 20) {
    return { eleve: ligne, brute: saisie, valeur: null, invalide: true, modifie: true };
  }
  const valeur = Math.round(nombre * 100) / 100;
  return { eleve: ligne, brute: saisie, valeur, invalide: false, modifie: valeur !== initiale };
}

function BlocStat({ label, valeur, detail }: { label: string; valeur: string; detail?: string }) {
  return (
    <div className="bg-surface px-4 py-3">
      <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">{label}</p>
      <p className="mt-1.5 text-[18px] leading-none font-semibold text-ink tabular">{valeur}</p>
      {detail ? <p className="mt-1.5 text-[11px] text-muted">{detail}</p> : null}
    </div>
  );
}

/** Rapport d'import CSV : résumé + détail ligne à ligne. */
function RapportImport({ rapport }: { rapport: RapportImportNotes }) {
  return (
    <div className="space-y-2.5">
      {rapport.colonnesManquantes.length > 0 ? (
        <Alert>
          Colonnes manquantes : {rapport.colonnesManquantes.join(', ')}. La première ligne doit contenir{' '}
          <code>matricule;note</code>.
        </Alert>
      ) : rapport.enregistrees > 0 ? (
        <div className="rounded-md border border-ok/20 bg-ok-soft px-3 py-2 text-[13px] text-ok">
          Import terminé : {rapport.enregistrees} note{rapport.enregistrees > 1 ? 's' : ''} enregistrée
          {rapport.enregistrees > 1 ? 's' : ''}
          {rapport.ignorees > 0 ? ` · ${rapport.ignorees} ligne${rapport.ignorees > 1 ? 's' : ''} sans note ignorée${rapport.ignorees > 1 ? 's' : ''}` : ''}
          {rapport.invalides > 0 ? ` · ${rapport.invalides} ligne${rapport.invalides > 1 ? 's' : ''} en erreur ignorée${rapport.invalides > 1 ? 's' : ''}` : ''}.
        </div>
      ) : rapport.total === 0 ? (
        <div className="rounded-md border border-line bg-paper px-3 py-2 text-[12.5px] text-muted">
          Aucune ligne à importer.
        </div>
      ) : rapport.valides === 0 ? (
        <div className="rounded-md border border-line bg-paper px-3 py-2 text-[12.5px] text-muted">
          Aucune ligne valide : corrigez le fichier puis relancez l’import.
        </div>
      ) : (
        <div className="rounded-md border border-line bg-paper px-3 py-2 text-[12.5px] text-muted">
          {rapport.valides} ligne{rapport.valides > 1 ? 's' : ''} valide{rapport.valides > 1 ? 's' : ''} sans
          note : aucune note modifiée.
          {rapport.invalides > 0
            ? ` ${rapport.invalides} ligne${rapport.invalides > 1 ? 's' : ''} en erreur ignorée${rapport.invalides > 1 ? 's' : ''}.`
            : ''}
        </div>
      )}

      {rapport.lignes.length > 0 ? (
        <div className="max-h-56 overflow-y-auto rounded-md border border-line">
          <Table>
            <thead className="sticky top-0">
              <tr>
                <Th>Ligne</Th>
                <Th>Matricule</Th>
                <Th>Élève</Th>
                <Th className="text-right">Note</Th>
                <Th>Statut</Th>
              </tr>
            </thead>
            <tbody>
              {rapport.lignes.map((ligne) => (
                <tr key={ligne.numero}>
                  <Td className="tabular text-muted">{ligne.numero}</Td>
                  <Td>
                    <span className="font-mono text-[11.5px] text-ink-2">{ligne.matricule || '—'}</span>
                  </Td>
                  <Td>
                    {ligne.eleve ? (
                      <span className="text-ink">
                        {ligne.eleve.prenom} {ligne.eleve.nom}
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </Td>
                  <Td className="text-right font-mono tabular">
                    {ligne.valeur === null ? '—' : formatNote(ligne.valeur)}
                  </Td>
                  <Td>
                    {ligne.erreurs.length > 0 ? (
                      <span className="text-[12px] text-red">{ligne.erreurs.join(' ')}</span>
                    ) : (
                      <Badge tone="ok">Valide</Badge>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      ) : null}
    </div>
  );
}

function ImportNotesModal({
  ouvert,
  onFermer,
  grille,
}: {
  ouvert: boolean;
  onFermer: () => void;
  grille: GrilleNotes;
}) {
  const [csv, setCsv] = useState('');
  const [rapport, setRapport] = useState<RapportImportNotes | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const importer = useImporterNotes();

  function reinitialiser() {
    setCsv('');
    setRapport(null);
    setErreur(null);
  }

  function fermer() {
    reinitialiser();
    onFermer();
  }

  function remplirModele() {
    setCsv(modeleCsvImportNotes(grille.eleves.map((eleve) => eleve.matricule)));
    setRapport(null);
    setErreur(null);
  }

  async function lancer() {
    setErreur(null);
    const texte = csv.trim();
    if (!texte) {
      setErreur('Collez un contenu CSV (matricule;note) ou partez de la liste de la classe.');
      return;
    }
    try {
      const resultat = await importer.mutateAsync({
        classeMatiereId: grille.classeMatiere.id,
        periodeId: grille.periode.id,
        type: grille.type,
        csv: texte,
      });
      setRapport(resultat);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Import impossible. Réessayez.');
    }
  }

  return (
    <Modal
      ouvert={ouvert}
      onFermer={fermer}
      large
      titre="Importer des notes (CSV)"
      description={`${grille.classeMatiere.classe.nom} · ${grille.classeMatiere.matiere.nom} · ${grille.periode.nom} · ${libelleTypeNote(grille.type)}`}
      footer={
        <>
          <Button variant="secondary" onClick={fermer}>
            {rapport?.enregistrees ? 'Terminer' : 'Annuler'}
          </Button>
          <Button icon={Upload} loading={importer.isPending} onClick={() => void lancer()}>
            Importer les notes
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-[12.5px] leading-relaxed text-muted">
          Deux colonnes séparées par <code className="font-mono">;</code> ou une tabulation :{' '}
          <strong className="font-medium text-ink-2">matricule</strong> puis{' '}
          <strong className="font-medium text-ink-2">note</strong> (0 à 20, virgule ou point acceptés). Une
          note vide est ignorée (la note existante est conservée). Les lignes valides sont enregistrées
          immédiatement ; les lignes en erreur sont ignorées.
        </p>
        <div>
          <Button variant="secondary" size="sm" icon={FileSpreadsheet} onClick={remplirModele}>
            Partir de la liste de la classe
          </Button>
        </div>
        <textarea
          value={csv}
          onChange={(evenement) => setCsv(evenement.target.value)}
          rows={7}
          spellCheck={false}
          aria-label="Contenu CSV des notes"
          placeholder={'matricule;note\nLP-2026-0001;12,5\nLP-2026-0002;'}
          className="w-full rounded-md border border-line-strong bg-surface p-2.5 font-mono text-[12px] leading-relaxed text-ink placeholder:text-muted/70 focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
        />
        {erreur ? <Alert>{erreur}</Alert> : null}
        {rapport ? <RapportImport rapport={rapport} /> : null}
      </div>
    </Modal>
  );
}

/** Grille éditable d'une classe-matière pour une période et un type d'évaluation. */
function GrilleEdition({ grille }: { grille: GrilleNotes }) {
  const [modifs, setModifs] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);
  const [importOuvert, setImportOuvert] = useState(false);
  const enregistrer = useEnregistrerNotes();

  const verrouillee = grille.periode.verrouillee;
  const modifiable = grille.peutSaisir && !verrouillee;

  const lignes = grille.eleves.map((eleve) => analyserSaisie(eleve, modifs[eleve.id]));
  const modifications = lignes.filter((ligne) => ligne.modifie);
  const invalides = modifications.filter((ligne) => ligne.invalide);
  const valeurs = lignes
    .filter((ligne) => !ligne.invalide && ligne.valeur !== null)
    .map((ligne) => ligne.valeur as number);

  const stats =
    valeurs.length === 0
      ? null
      : {
          moyenne: Math.round((valeurs.reduce((total, v) => total + v, 0) / valeurs.length) * 100) / 100,
          min: Math.min(...valeurs),
          max: Math.max(...valeurs),
          nombre: valeurs.length,
          taux: Math.round((valeurs.filter((v) => v >= 10).length / valeurs.length) * 1000) / 10,
        };

  const enseignant = grille.classeMatiere.enseignant;

  function majValeur(eleveId: string, valeur: string) {
    setSucces(null);
    setErreur(null);
    setModifs((precedentes) => ({ ...precedentes, [eleveId]: valeur }));
  }

  function annuler() {
    setModifs({});
    setErreur(null);
  }

  async function sauver() {
    setErreur(null);
    setSucces(null);
    if (invalides.length > 0) {
      setErreur('Corrigez les notes en rouge (valeurs entre 0 et 20) avant d’enregistrer.');
      return;
    }
    if (modifications.length === 0) return;
    try {
      const resultat = await enregistrer.mutateAsync({
        classeMatiereId: grille.classeMatiere.id,
        periodeId: grille.periode.id,
        type: grille.type,
        notes: modifications.map((ligne) => ({ eleveId: ligne.eleve.id, valeur: ligne.valeur })),
      });
      setModifs({});
      setSucces(
        `${resultat.enregistrees} note${resultat.enregistrees > 1 ? 's' : ''} enregistrée${resultat.enregistrees > 1 ? 's' : ''}` +
          (resultat.supprimees > 0
            ? ` · ${resultat.supprimees} note${resultat.supprimees > 1 ? 's' : ''} effacée${resultat.supprimees > 1 ? 's' : ''}`
            : '') +
          '.',
      );
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Enregistrement impossible. Réessayez.');
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-2.5">
        <p className="text-[12.5px] text-muted">
          <span className="font-medium text-ink-2">{grille.classeMatiere.matiere.nom}</span> · coefficient{' '}
          {grille.classeMatiere.coefficient} ·{' '}
          {enseignant ? `${enseignant.prenom} ${enseignant.nom}` : 'sans enseignant'}
          {grille.periode.dateLimiteSaisie
            ? ` · limite de saisie : ${formatDate(grille.periode.dateLimiteSaisie)}`
            : ''}
        </p>
        <Badge tone={verrouillee ? 'warn' : 'ok'}>
          {verrouillee ? (
            <>
              <Lock size={11} aria-hidden="true" /> Période verrouillée
            </>
          ) : (
            'Période ouverte'
          )}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-px border-b border-line bg-line sm:grid-cols-4">
        <BlocStat
          label="Moyenne"
          valeur={stats ? formatDecimal(stats.moyenne, 2) : '—'}
          detail={stats ? 'sur la sélection affichée' : 'aucune note'}
        />
        <BlocStat label="Notes saisies" valeur={`${valeurs.length} / ${grille.eleves.length}`} />
        <BlocStat
          label="Minimum – Maximum"
          valeur={stats ? `${formatNote(stats.min)} – ${formatNote(stats.max)}` : '—'}
        />
        <BlocStat
          label="Taux de réussite"
          valeur={stats ? `${formatDecimal(stats.taux, 1)} %` : '—'}
          detail="notes ≥ 10/20"
        />
      </div>

      {!grille.peutSaisir ? (
        <div className="px-4 pt-3">
          <Alert tone="warn">
            Vous consultez la grille d’une matière dont vous n’êtes pas l’enseignant : la saisie est
            désactivée.
          </Alert>
        </div>
      ) : verrouillee ? (
        <div className="px-4 pt-3">
          <Alert tone="warn">
            La période « {grille.periode.nom} » est verrouillée : les notes sont en lecture seule.
          </Alert>
        </div>
      ) : null}

      {erreur || succes ? (
        <div className="space-y-2 px-4 pt-3">
          {erreur ? <Alert>{erreur}</Alert> : null}
          {succes ? (
            <div
              role="status"
              className="rounded-md border border-ok/20 bg-ok-soft px-3 py-2 text-[13px] text-ok"
            >
              {succes}
            </div>
          ) : null}
        </div>
      ) : null}

      <Table>
        <thead>
          <tr>
            <Th>Élève</Th>
            <Th className="w-[150px]">Note / 20</Th>
            <Th>État</Th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((ligne, index) => {
            const { eleve, invalide, modifie, valeur, brute } = ligne;
            return (
              <tr key={eleve.id} className="transition-colors hover:bg-surface-2/40">
                <Td>
                  <div className="flex items-center gap-2.5">
                    <Avatar prenom={eleve.prenom} nom={eleve.nom} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">
                        {eleve.prenom} {eleve.nom}
                      </p>
                      <p className="font-mono text-[10.5px] text-muted">{eleve.matricule}</p>
                    </div>
                  </div>
                </Td>
                <Td>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    data-note-index={index}
                    value={brute}
                    onChange={(evenement) => majValeur(eleve.id, evenement.target.value)}
                    onKeyDown={(evenement) => {
                      if (evenement.key === 'Enter') {
                        evenement.preventDefault();
                        const suivant = document.querySelector<HTMLInputElement>(
                          `input[data-note-index="${index + 1}"]`,
                        );
                        suivant?.focus();
                        suivant?.select();
                      }
                    }}
                    onFocus={(evenement) => evenement.currentTarget.select()}
                    disabled={!modifiable}
                    placeholder="—"
                    aria-label={`Note de ${eleve.prenom} ${eleve.nom}`}
                    aria-invalid={invalide || undefined}
                    className={cx(
                      'h-9 w-24 rounded-md border bg-surface px-2.5 text-right font-mono text-[13px] text-ink tabular transition-colors focus:ring-2 focus:outline-none disabled:cursor-not-allowed disabled:bg-paper disabled:text-muted',
                      invalide
                        ? 'border-red focus:border-red focus:ring-red/20'
                        : 'border-line-strong hover:border-ink-2/60 focus:border-accent focus:ring-accent/25',
                    )}
                  />
                </Td>
                <Td>
                  {invalide ? (
                    <Badge tone="danger">Note invalide</Badge>
                  ) : modifie && valeur === null && eleve.note !== null ? (
                    <Badge tone="warn">Sera effacée</Badge>
                  ) : modifie ? (
                    <Badge tone="accent">Modifiée</Badge>
                  ) : valeur === null ? (
                    <Badge tone="neutral">Manquante</Badge>
                  ) : (
                    <Badge tone="ok">Saisie</Badge>
                  )}
                </Td>
              </tr>
            );
          })}
          {lignes.length === 0 ? (
            <tr>
              <td colSpan={3} className="px-5 py-8 text-center text-[13px] text-muted">
                Aucun élève actif dans cette classe.
              </td>
            </tr>
          ) : null}
        </tbody>
      </Table>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
        <p className="text-[12.5px] text-muted">
          {modifications.length > 0
            ? `${modifications.length} modification${modifications.length > 1 ? 's' : ''} non enregistrée${modifications.length > 1 ? 's' : ''}`
            : 'Aucune modification en attente.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={Upload}
            disabled={!modifiable}
            onClick={() => setImportOuvert(true)}
          >
            Importer un CSV
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={Undo2}
            disabled={modifications.length === 0 || enregistrer.isPending}
            onClick={annuler}
          >
            Annuler
          </Button>
          <Button
            size="sm"
            icon={Save}
            loading={enregistrer.isPending}
            disabled={!modifiable || modifications.length === 0 || invalides.length > 0}
            onClick={() => void sauver()}
          >
            Enregistrer
          </Button>
        </div>
      </div>

      <ImportNotesModal ouvert={importOuvert} onFermer={() => setImportOuvert(false)} grille={grille} />
    </div>
  );
}

export function SaisieNotesPanel({
  classes,
  periodes,
  user,
}: {
  classes: ClasseItem[];
  periodes: PeriodeItem[];
  user: AuthUser;
}) {
  const estEnseignant = user.role === 'enseignant';
  const [classeChoisie, setClasseChoisie] = useState<string | null>(null);
  const [matiereChoisie, setMatiereChoisie] = useState<string | null>(null);
  const [periodeChoisie, setPeriodeChoisie] = useState<string | null>(null);
  const [type, setType] = useState<TypeNote>('devoir');

  const classe = classes.find((c) => c.id === classeChoisie) ?? classes[0];
  const matieres = classe?.matieres ?? [];
  const matiere =
    matieres.find((m) => m.id === matiereChoisie) ??
    (estEnseignant ? matieres.find((m) => m.enseignant?.id === user.id) : undefined) ??
    matieres[0];
  const periode =
    periodes.find((p) => p.id === periodeChoisie) ??
    periodes.find((p) => !p.verrouillee) ??
    periodes[0];

  const grille = useGrilleNotes(
    matiere && periode ? { classeMatiereId: matiere.id, periodeId: periode.id, type } : null,
  );

  if (classes.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={ClipboardList}
          title="Aucune classe ouverte"
          description="Créez une classe pour pouvoir saisir des notes."
        />
      </Card>
    );
  }

  if (periodes.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={ClipboardList}
          title="Aucune période configurée"
          description="Définissez au moins une période (trimestre, semestre…) dans l’onglet Périodes avant de saisir des notes."
        />
      </Card>
    );
  }

  return (
    <Card padded={false}>
      <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-2 xl:grid-cols-4">
        <Select
          label="Classe"
          value={classe?.id ?? ''}
          onChange={(evenement) => {
            setClasseChoisie(evenement.target.value);
            setMatiereChoisie(null);
          }}
        >
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom} · {c.effectif} élève{c.effectif > 1 ? 's' : ''}
            </option>
          ))}
        </Select>
        <Select
          label="Matière"
          value={matiere?.id ?? ''}
          onChange={(evenement) => setMatiereChoisie(evenement.target.value)}
          disabled={matieres.length === 0}
        >
          {matieres.length === 0 ? <option value="">Aucune matière</option> : null}
          {matieres.map((m) => (
            <option key={m.id} value={m.id}>
              {m.matiere.nom} (coef. {m.coefficient}) —{' '}
              {m.enseignant ? `${m.enseignant.prenom} ${m.enseignant.nom}` : 'sans enseignant'}
            </option>
          ))}
        </Select>
        <Select
          label="Période"
          value={periode?.id ?? ''}
          onChange={(evenement) => setPeriodeChoisie(evenement.target.value)}
        >
          {periodes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nom}
              {p.verrouillee ? ' (verrouillée)' : ''}
            </option>
          ))}
        </Select>
        <Select
          label="Type d’évaluation"
          value={type}
          onChange={(evenement) => setType(evenement.target.value as TypeNote)}
        >
          {(grille.data?.types ?? [...NOTE_TYPES]).map((t) => (
            <option key={t} value={t}>
              {libelleTypeNote(t)}
            </option>
          ))}
        </Select>
      </div>

      {matieres.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Aucune matière dans cette classe"
          description="Ajoutez des matières à la classe depuis sa fiche avant de saisir des notes."
        />
      ) : grille.isError ? (
        <ErrorState
          message={grille.error instanceof ApiError ? grille.error.message : 'Grille indisponible.'}
          onRetry={() => void grille.refetch()}
        />
      ) : grille.isLoading || !grille.data ? (
        <div className="space-y-3 p-5" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      ) : (
        <GrilleEdition
          key={`${grille.data.classeMatiere.id}|${grille.data.periode.id}|${grille.data.type}`}
          grille={grille.data}
        />
      )}
    </Card>
  );
}
