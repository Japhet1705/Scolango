import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Plus } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useClasses, useCreerClasse, useReferentiel } from '@/lib/queries';
import type { CreerClassePayload } from '@/lib/types';
import { formatDecimal, formatMontant, nomComplet } from '@/lib/format';
import {
  Alert,
  Button,
  Card,
  ErrorState,
  Input,
  LienBouton,
  PageHeader,
  Select,
  Skeleton,
} from '@/components/ui';

interface LigneMatiere {
  coche: boolean;
  coefficient: string;
  enseignantId: string;
}

const LIGNE_VIDE: LigneMatiere = { coche: false, coefficient: '1', enseignantId: '' };

export function NouvelleClassePage() {
  const navigate = useNavigate();
  const { data: ref, isLoading, isError, refetch } = useReferentiel();
  const { data: classesExistantes } = useClasses();
  const creer = useCreerClasse();

  const [nom, setNom] = useState('');
  const [anneeId, setAnneeId] = useState('');
  const [niveauId, setNiveauId] = useState('');
  const [serieId, setSerieId] = useState('');
  const [capacite, setCapacite] = useState('');
  const [profId, setProfId] = useState('');
  const [modeleId, setModeleId] = useState('');
  const [selection, setSelection] = useState<Record<string, LigneMatiere>>({});
  const [inscription, setInscription] = useState('');
  const [scolarite, setScolarite] = useState('');
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreurGlobale, setErreurGlobale] = useState<string | null>(null);

  useEffect(() => {
    if (!ref) return;
    setAnneeId((valeur) => valeur || ref.annees.find((a) => a.active)?.id || ref.annees[0]?.id || '');
    setSelection((precedente) => {
      if (Object.keys(precedente).length > 0) return precedente;
      const initiale: Record<string, LigneMatiere> = {};
      for (const matiere of ref.matieres) initiale[matiere.id] = { ...LIGNE_VIDE };
      return initiale;
    });
  }, [ref]);

  const seriesDuNiveau = useMemo(
    () => ref?.series.filter((serie) => serie.niveauId === niveauId) ?? [],
    [ref, niveauId],
  );
  const matieresChoisies = useMemo(
    () => (ref ? ref.matieres.filter((m) => selection[m.id]?.coche) : []),
    [ref, selection],
  );
  const totalCoefficients = matieresChoisies.reduce(
    (total, m) => total + (Number(selection[m.id]?.coefficient) || 0),
    0,
  );
  const niveauSelectionne = ref?.niveaux.find((n) => n.id === niveauId) ?? null;
  const fraisTotal = (Number(inscription) || 0) + (Number(scolarite) || 0);

  function majLigne(id: string, partiel: Partial<LigneMatiere>) {
    setSelection((precedente) => ({
      ...precedente,
      [id]: { ...(precedente[id] ?? LIGNE_VIDE), ...partiel },
    }));
  }

  function copierDepuis(classeId: string) {
    setModeleId(classeId);
    if (!classeId || !ref) return;
    const modele = classesExistantes?.data.find((c) => c.id === classeId);
    const suivante: Record<string, LigneMatiere> = {};
    for (const matiere of ref.matieres) {
      const existante = modele?.matieres.find((cm) => cm.matiere.id === matiere.id);
      suivante[matiere.id] = existante
        ? {
            coche: true,
            coefficient: String(existante.coefficient),
            enseignantId: existante.enseignant?.id ?? '',
          }
        : { ...LIGNE_VIDE };
    }
    setSelection(suivante);
    if (modele?.profPrincipal) setProfId(modele.profPrincipal.id);
  }

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    if (!ref) return;

    const erreursLocales: Record<string, string> = {};
    if (nom.trim().length === 0) erreursLocales.nom = 'Le nom de la classe est requis.';
    if (!anneeId) erreursLocales.annee = 'Choisissez une année scolaire.';
    if (!niveauId) erreursLocales.niveau = 'Choisissez un niveau.';
    if (matieresChoisies.length === 0) {
      erreursLocales.matieres = 'Choisissez au moins une matière.';
    }
    for (const matiere of matieresChoisies) {
      const coefficient = Number(selection[matiere.id]?.coefficient);
      if (!Number.isFinite(coefficient) || coefficient < 0.5 || coefficient > 20) {
        erreursLocales[`matieres.${matiere.id}`] = `Coefficient invalide pour ${matiere.nom} (0,5 à 20).`;
      }
    }
    if (capacite !== '') {
      const valeur = Number(capacite);
      if (!Number.isInteger(valeur) || valeur < 1 || valeur > 200) {
        erreursLocales.capacite = 'Capacité attendue : entier entre 1 et 200.';
      }
    }
    const montantInscription = inscription === '' ? 0 : Number(inscription);
    const montantScolarite = scolarite === '' ? 0 : Number(scolarite);
    if (!Number.isFinite(montantInscription) || montantInscription < 0) {
      erreursLocales.inscription = 'Montant invalide.';
    }
    if (!Number.isFinite(montantScolarite) || montantScolarite < 0) {
      erreursLocales.scolarite = 'Montant invalide.';
    }

    setErreurs(erreursLocales);
    setErreurGlobale(null);
    if (Object.keys(erreursLocales).length > 0) {
      setErreurGlobale('Corrigez les champs signalés avant de créer la classe.');
      return;
    }

    const payload: CreerClassePayload = {
      nom: nom.trim(),
      anneeScolaireId: anneeId,
      niveauId,
      matieres: matieresChoisies.map((matiere) => {
        const ligne = selection[matiere.id] ?? LIGNE_VIDE;
        return {
          matiereId: matiere.id,
          coefficient: Number(ligne.coefficient),
          ...(ligne.enseignantId ? { enseignantId: ligne.enseignantId } : {}),
        };
      }),
      ...(serieId ? { serieId } : {}),
      ...(capacite !== '' ? { capacite: Number(capacite) } : {}),
      ...(profId ? { profPrincipalId: profId } : {}),
      ...(montantInscription > 0 || montantScolarite > 0
        ? { frais: { montantInscription, montantScolarite } }
        : {}),
    };

    try {
      await creer.mutateAsync(payload);
      void navigate({ to: '/classes' });
    } catch (err) {
      if (err instanceof ApiError) {
        setErreurGlobale(err.message);
        if (Array.isArray(err.details)) {
          const parChamp: Record<string, string> = {};
          for (const detail of err.details as Array<{ path?: string | null; message?: string }>) {
            if (detail.path) parChamp[detail.path] = detail.message ?? 'Valeur invalide.';
          }
          setErreurs(parChamp);
        }
      } else {
        setErreurGlobale('Création impossible. Vérifiez votre connexion et réessayez.');
      }
    }
  }

  const actionsEntete = (
    <LienBouton to="/classes" variant="secondary" icon={ArrowLeft}>
      Retour aux classes
    </LienBouton>
  );

  if (isLoading) {
    return (
      <div>
        <PageHeader eyebrow="Scolarité" title="Nouvelle classe" actions={actionsEntete} />
        <div className="grid gap-4 lg:grid-cols-12">
          <Skeleton className="h-[420px] lg:col-span-8" />
          <Skeleton className="h-[300px] lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (isError || !ref) {
    return (
      <div>
        <PageHeader eyebrow="Scolarité" title="Nouvelle classe" actions={actionsEntete} />
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Scolarité"
        title="Nouvelle classe"
        description="Créez une classe pour une année scolaire : niveau, série, matières avec coefficients, enseignant et frais annuels."
        actions={actionsEntete}
      />

      <form id="form-classe" onSubmit={soumettre} noValidate className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <Card title="Informations" description="Identification de la classe">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Nom de la classe"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                placeholder="6e C"
                error={erreurs.nom}
                autoFocus
                maxLength={60}
              />
              <Select
                label="Année scolaire"
                value={anneeId}
                onChange={(e) => setAnneeId(e.target.value)}
              >
                {ref.annees.map((annee) => (
                  <option key={annee.id} value={annee.id}>
                    {annee.libelle}
                    {annee.active ? ' (active)' : ''}
                  </option>
                ))}
              </Select>
              <Select
                label="Niveau"
                value={niveauId}
                onChange={(e) => {
                  setNiveauId(e.target.value);
                  setSerieId('');
                }}
              >
                <option value="">Choisir un niveau…</option>
                {ref.niveaux.map((niveau) => (
                  <option key={niveau.id} value={niveau.id}>
                    {niveau.cycle.libelle} · {niveau.libelle}
                  </option>
                ))}
              </Select>
              <Select
                label="Série (facultatif)"
                value={serieId}
                onChange={(e) => setSerieId(e.target.value)}
                disabled={seriesDuNiveau.length === 0}
              >
                <option value="">
                  {seriesDuNiveau.length === 0 ? 'Aucune série pour ce niveau' : 'Aucune série'}
                </option>
                {seriesDuNiveau.map((serie) => (
                  <option key={serie.id} value={serie.id}>
                    Série {serie.code}
                    {serie.libelle ? ` — ${serie.libelle}` : ''}
                  </option>
                ))}
              </Select>
              <Input
                label="Capacité (facultatif)"
                type="number"
                min={1}
                max={200}
                value={capacite}
                onChange={(e) => setCapacite(e.target.value)}
                placeholder="40"
                error={erreurs.capacite}
              />
              <Select
                label="Professeur principal (facultatif)"
                value={profId}
                onChange={(e) => setProfId(e.target.value)}
              >
                <option value="">Non désigné</option>
                {ref.enseignants.map((enseignant) => (
                  <option key={enseignant.id} value={enseignant.id}>
                    {enseignant.nom} {enseignant.prenom}
                    {enseignant.specialite ? ` · ${enseignant.specialite}` : ''}
                  </option>
                ))}
              </Select>
            </div>
            {erreurs.annee || erreurs.niveau ? (
              <div className="mt-3 space-y-2">
                {erreurs.annee ? <Alert tone="warn">{erreurs.annee}</Alert> : null}
                {erreurs.niveau ? <Alert tone="warn">{erreurs.niveau}</Alert> : null}
              </div>
            ) : null}
          </Card>

          <Card
            title="Matières & coefficients"
            description="Cochez les matières de la classe, ajustez le coefficient et désignez l’enseignant."
            actions={
              classesExistantes && classesExistantes.data.length > 0 ? (
                <div className="w-52">
                  <Select
                    aria-label="Pré-remplir depuis une classe existante"
                    value={modeleId}
                    onChange={(e) => copierDepuis(e.target.value)}
                    className="h-8 text-[12px]"
                  >
                    <option value="">Pré-remplir depuis…</option>
                    {classesExistantes.data.map((classe) => (
                      <option key={classe.id} value={classe.id}>
                        {classe.nom}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : undefined
            }
          >
            {erreurs.matieres ? (
              <div className="mb-3">
                <Alert tone="warn">{erreurs.matieres}</Alert>
              </div>
            ) : null}
            <ul className="divide-y divide-line">
              {ref.matieres.map((matiere) => {
                const ligne = selection[matiere.id] ?? LIGNE_VIDE;
                const erreurLigne = erreurs[`matieres.${matiere.id}`];
                return (
                  <li key={matiere.id} className="py-2">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <label className="flex min-w-[180px] flex-1 cursor-pointer items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={ligne.coche}
                          onChange={(e) => majLigne(matiere.id, { coche: e.target.checked })}
                          className="h-4 w-4 accent-[var(--accent)]"
                        />
                        <span className="min-w-0">
                          <span
                            className={
                              ligne.coche
                                ? 'block truncate text-[13.5px] font-medium text-ink'
                                : 'block truncate text-[13.5px] text-ink-2'
                            }
                          >
                            {matiere.nom}
                          </span>
                          <span className="block font-mono text-[10px] tracking-wide text-muted uppercase">
                            {matiere.code}
                            {matiere.groupe ? ` · ${matiere.groupe}` : ''}
                          </span>
                        </span>
                      </label>
                      <label className="flex items-center gap-1.5 text-[11.5px] text-muted">
                        Coef.
                        <input
                          type="number"
                          min={0.5}
                          max={20}
                          step={0.5}
                          value={ligne.coefficient}
                          disabled={!ligne.coche}
                          onChange={(e) => majLigne(matiere.id, { coefficient: e.target.value })}
                          aria-label={`Coefficient de ${matiere.nom}`}
                          className="h-8 w-16 rounded-md border border-line-strong bg-surface px-2 text-right font-mono text-[12.5px] text-ink disabled:opacity-40"
                        />
                      </label>
                      <select
                        value={ligne.enseignantId}
                        disabled={!ligne.coche}
                        onChange={(e) => majLigne(matiere.id, { enseignantId: e.target.value })}
                        aria-label={`Enseignant de ${matiere.nom}`}
                        className="h-8 w-[176px] rounded-md border border-line-strong bg-surface px-2 text-[12px] text-ink disabled:opacity-40"
                      >
                        <option value="">Enseignant…</option>
                        {ref.enseignants.map((enseignant) => (
                          <option key={enseignant.id} value={enseignant.id}>
                            {enseignant.nom} {enseignant.prenom}
                          </option>
                        ))}
                      </select>
                    </div>
                    {erreurLigne ? <p className="mt-1 text-[12px] text-red">{erreurLigne}</p> : null}
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card
            title="Frais annuels"
            description="Facultatif — montants en FCFA. Les échéances seront ajoutées avec le module Finance (P5)."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Frais d’inscription"
                type="number"
                min={0}
                step={500}
                value={inscription}
                onChange={(e) => setInscription(e.target.value)}
                placeholder="30000"
                error={erreurs.inscription}
              />
              <Input
                label="Scolarité annuelle"
                type="number"
                min={0}
                step={500}
                value={scolarite}
                onChange={(e) => setScolarite(e.target.value)}
                placeholder="240000"
                error={erreurs.scolarite}
              />
            </div>
          </Card>
        </div>

        <div className="lg:col-span-4">
          <Card title="Récapitulatif" className="lg:sticky lg:top-20">
            <dl className="space-y-2 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Classe</dt>
                <dd className="text-right font-medium text-ink">{nom.trim() || '—'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Niveau</dt>
                <dd className="text-ink-2">
                  {niveauSelectionne
                    ? `${niveauSelectionne.cycle.libelle} · ${niveauSelectionne.libelle}`
                    : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Matières</dt>
                <dd className="font-mono text-ink-2">{matieresChoisies.length}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Total coefficients</dt>
                <dd className="font-mono text-ink-2">{formatDecimal(totalCoefficients, 1)}</dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-line pt-2">
                <dt className="text-muted">Frais annuels</dt>
                <dd className="font-mono text-ink-2">{formatMontant(fraisTotal)}</dd>
              </div>
            </dl>

            {matieresChoisies.length > 0 ? (
              <ul className="mt-3 max-h-44 space-y-1 overflow-y-auto border-t border-line pt-2 text-[12px]">
                {matieresChoisies.map((matiere) => (
                  <li key={matiere.id} className="flex justify-between gap-2 text-muted">
                    <span className="truncate">{matiere.nom}</span>
                    <span className="shrink-0 font-mono text-ink-2">
                      ×{selection[matiere.id]?.coefficient ?? '1'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}

            {profId ? (
              <p className="mt-3 border-t border-line pt-2 text-[12px] text-muted">
                Professeur principal :{' '}
                <span className="text-ink-2">
                  {(() => {
                    const prof = ref.enseignants.find((e) => e.id === profId);
                    return prof ? nomComplet(prof) : '—';
                  })()}
                </span>
              </p>
            ) : null}

            {erreurGlobale ? (
              <div className="mt-4">
                <Alert>{erreurGlobale}</Alert>
              </div>
            ) : null}

            <div className="mt-4 flex flex-col gap-2">
              <Button type="submit" form="form-classe" icon={Plus} loading={creer.isPending}>
                Créer la classe
              </Button>
              <LienBouton to="/classes" variant="secondary" className="w-full">
                Annuler
              </LienBouton>
            </div>
          </Card>
        </div>
      </form>
    </div>
  );
}
