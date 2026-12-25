import { useState, type FormEvent } from 'react';
import { GraduationCap, Layers, Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import { ApiError } from '@/lib/api';
import {
  useCreerCycle,
  useCreerNiveau,
  useCreerSerie,
  useModifierCycle,
  useModifierNiveau,
  useModifierSerie,
  useReferentiel,
  useSupprimerCycle,
  useSupprimerNiveau,
  useSupprimerSerie,
} from '@/lib/queries';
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

type TypeEntite = 'cycle' | 'niveau' | 'serie';

const LIBELLES_ENTITE: Record<TypeEntite, string> = {
  cycle: 'cycle',
  niveau: 'niveau',
  serie: 'série',
};

export function ReferentielPanel({ peutGerer }: { peutGerer: boolean }) {
  const requete = useReferentiel();
  const creerCycle = useCreerCycle();
  const modifierCycle = useModifierCycle();
  const supprimerCycle = useSupprimerCycle();
  const creerNiveau = useCreerNiveau();
  const modifierNiveau = useModifierNiveau();
  const supprimerNiveau = useSupprimerNiveau();
  const creerSerie = useCreerSerie();
  const modifierSerie = useModifierSerie();
  const supprimerSerie = useSupprimerSerie();

  const [entite, setEntite] = useState<TypeEntite | null>(null);
  const [enEdition, setEnEdition] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [libelle, setLibelle] = useState('');
  const [ordre, setOrdre] = useState('');
  const [cycleId, setCycleId] = useState('');
  const [niveauId, setNiveauId] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [suppression, setSuppression] = useState<{ entite: TypeEntite; id: string; nom: string } | null>(null);
  const [erreurSuppression, setErreurSuppression] = useState<string | null>(null);

  const referentiel = requete.data;
  const cycles = referentiel?.cycles ?? [];
  const niveaux = referentiel?.niveaux ?? [];
  const series = referentiel?.series ?? [];
  const enCours =
    creerCycle.isPending || modifierCycle.isPending || creerNiveau.isPending || modifierNiveau.isPending ||
    creerSerie.isPending || modifierSerie.isPending;

  function ouvrirCreation(type: TypeEntite) {
    setEntite(type);
    setEnEdition(null);
    setCode('');
    setLibelle('');
    setOrdre('');
    setCycleId(cycles[0]?.id ?? '');
    setNiveauId(niveaux[0]?.id ?? '');
    setErreur(null);
  }

  function ouvrirEdition(
    type: TypeEntite,
    item: { id: string; code?: string; libelle?: string | null; ordre?: number; cycleId?: string; niveauId?: string },
  ) {
    setEntite(type);
    setEnEdition(item.id);
    setCode(item.code ?? '');
    setLibelle(item.libelle ?? '');
    setOrdre(item.ordre !== undefined ? String(item.ordre) : '');
    setCycleId(item.cycleId ?? cycles[0]?.id ?? '');
    setNiveauId(item.niveauId ?? niveaux[0]?.id ?? '');
    setErreur(null);
  }

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    if (!entite) return;
    setErreur(null);
    try {
      if (entite === 'cycle') {
        if (code.trim().length < 1 || libelle.trim().length < 2) {
          setErreur('Le code et le libellé (2 caractères minimum) sont requis.');
          return;
        }
        const payload = { code: code.trim(), libelle: libelle.trim() };
        if (enEdition) await modifierCycle.mutateAsync({ id: enEdition, ...payload });
        else await creerCycle.mutateAsync(payload);
      } else if (entite === 'niveau') {
        if (libelle.trim().length < 1) {
          setErreur('Le libellé est requis.');
          return;
        }
        if (!cycleId) {
          setErreur('Choisissez un cycle.');
          return;
        }
        const ordreTexte = ordre.trim();
        const ordreNombre = ordreTexte === '' ? undefined : Number(ordreTexte);
        if (ordreNombre !== undefined && (!Number.isInteger(ordreNombre) || ordreNombre < 0 || ordreNombre > 99)) {
          setErreur('Ordre entier entre 0 et 99.');
          return;
        }
        const payload = {
          libelle: libelle.trim(),
          cycleId,
          ...(ordreNombre !== undefined ? { ordre: ordreNombre } : {}),
        };
        if (enEdition) await modifierNiveau.mutateAsync({ id: enEdition, ...payload });
        else await creerNiveau.mutateAsync(payload);
      } else {
        if (code.trim().length < 1) {
          setErreur('Le code est requis.');
          return;
        }
        if (!niveauId) {
          setErreur('Choisissez un niveau.');
          return;
        }
        const payload = { code: code.trim(), libelle: libelle.trim() || null, niveauId };
        if (enEdition) await modifierSerie.mutateAsync({ id: enEdition, ...payload });
        else await creerSerie.mutateAsync(payload);
      }
      setEntite(null);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Enregistrement impossible. Réessayez.');
    }
  }

  async function confirmerSuppression() {
    if (!suppression) return;
    setErreurSuppression(null);
    try {
      if (suppression.entite === 'cycle') await supprimerCycle.mutateAsync(suppression.id);
      else if (suppression.entite === 'niveau') await supprimerNiveau.mutateAsync(suppression.id);
      else await supprimerSerie.mutateAsync(suppression.id);
      setSuppression(null);
    } catch (err) {
      setErreurSuppression(err instanceof ApiError ? err.message : 'Suppression impossible. Réessayez.');
    }
  }

  if (requete.isLoading) {
    return (
      <div className="space-y-3" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
    );
  }
  if (requete.isError || !referentiel) {
    return (
      <Card>
        <ErrorState onRetry={() => void requete.refetch()} />
      </Card>
    );
  }

  const formulaireOuvert = entite !== null;
  const titreModal = enEdition
    ? `Modifier ${entite ? LIBELLES_ENTITE[entite] : ''}`
    : `Nouveau ${entite ? LIBELLES_ENTITE[entite] : ''}`;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        {/* Cycles */}
        <Card
          title="Cycles"
          description="Regroupent les niveaux (primaire, collège, lycée…). Le code sert aux bulletins et aux filtres."
          actions={peutGerer ? <Button variant="secondary" size="sm" icon={Plus} onClick={() => ouvrirCreation('cycle')}>Ajouter</Button> : undefined}
          padded={false}
        >
          {cycles.length === 0 ? (
            <EmptyState icon={Layers} title="Aucun cycle" description="Créez un premier cycle (par exemple « COL » — Collège)." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Code</Th>
                  <Th>Libellé</Th>
                  <Th className="text-right">Niveaux</Th>
                  {peutGerer ? <Th className="text-right">Actions</Th> : null}
                </tr>
              </thead>
              <tbody>
                {cycles.map((cycle) => (
                  <tr key={cycle.id}>
                    <Td><Badge tone="accent">{cycle.code}</Badge></Td>
                    <Td className="text-ink-2">{cycle.libelle}</Td>
                    <Td className="text-right tabular">{cycle.nbNiveaux}</Td>
                    {peutGerer ? (
                      <Td className="text-right whitespace-nowrap">
                        <IconButton label={`Modifier ${cycle.libelle}`} icon={Pencil} onClick={() => ouvrirEdition('cycle', cycle)} />
                        <IconButton label={`Supprimer ${cycle.libelle}`} icon={Trash2} onClick={() => { setErreurSuppression(null); setSuppression({ entite: 'cycle', id: cycle.id, nom: cycle.libelle }); }} />
                      </Td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        {/* Séries */}
        <Card
          title="Séries"
          description="Séries rattachées à un niveau (A, C, D, littéraire, scientifique…)."
          actions={peutGerer ? <Button variant="secondary" size="sm" icon={Plus} onClick={() => ouvrirCreation('serie')} disabled={niveaux.length === 0}>Ajouter</Button> : undefined}
          padded={false}
        >
          {series.length === 0 ? (
            <EmptyState icon={Tags} title="Aucune série" description={niveaux.length === 0 ? 'Créez d’abord un niveau.' : 'Ajoutez les séries de vos niveaux (ex. 2nde A, 1ère D).'} />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Code</Th>
                  <Th>Libellé</Th>
                  <Th>Niveau</Th>
                  <Th className="text-right">Classes</Th>
                  {peutGerer ? <Th className="text-right">Actions</Th> : null}
                </tr>
              </thead>
              <tbody>
                {series.map((serie) => (
                  <tr key={serie.id}>
                    <Td><span className="font-mono text-[12px] font-medium text-ink">{serie.code}</span></Td>
                    <Td className="text-ink-2">{serie.libelle ?? '—'}</Td>
                    <Td className="text-[12.5px] text-muted">{niveaux.find((n) => n.id === serie.niveauId)?.libelle ?? '—'}</Td>
                    <Td className="text-right tabular">{serie.nbClasses}</Td>
                    {peutGerer ? (
                      <Td className="text-right whitespace-nowrap">
                        <IconButton label={`Modifier ${serie.code}`} icon={Pencil} onClick={() => ouvrirEdition('serie', serie)} />
                        <IconButton label={`Supprimer ${serie.code}`} icon={Trash2} onClick={() => { setErreurSuppression(null); setSuppression({ entite: 'serie', id: serie.id, nom: serie.code }); }} />
                      </Td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      {/* Niveaux */}
      <Card
        title="Niveaux"
        description="Ordre d’affichage (6e → 3e…), cycle de rattachement et nombre de classes / séries."
        actions={peutGerer ? <Button variant="secondary" size="sm" icon={Plus} onClick={() => ouvrirCreation('niveau')} disabled={cycles.length === 0}>Ajouter</Button> : undefined}
        padded={false}
      >
        {niveaux.length === 0 ? (
          <EmptyState icon={GraduationCap} title="Aucun niveau" description="Créez d’abord un cycle, puis ajoutez les niveaux (6e, 5e, 4e…)." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Niveau</Th>
                <Th>Cycle</Th>
                <Th className="text-right">Ordre</Th>
                <Th className="text-right">Classes</Th>
                <Th className="text-right">Séries</Th>
                {peutGerer ? <Th className="text-right">Actions</Th> : null}
              </tr>
            </thead>
            <tbody>
              {niveaux.map((niveau) => (
                <tr key={niveau.id}>
                  <Td><span className="font-medium text-ink">{niveau.libelle}</span></Td>
                  <Td><Badge tone="neutral">{niveau.cycle.code}</Badge> <span className="text-[12.5px] text-muted">{niveau.cycle.libelle}</span></Td>
                  <Td className="text-right tabular">{niveau.ordre}</Td>
                  <Td className="text-right tabular">{niveau.nbClasses}</Td>
                  <Td className="text-right tabular">{niveau.nbSeries}</Td>
                  {peutGerer ? (
                    <Td className="text-right whitespace-nowrap">
                      <IconButton label={`Modifier ${niveau.libelle}`} icon={Pencil} onClick={() => ouvrirEdition('niveau', niveau)} />
                      <IconButton label={`Supprimer ${niveau.libelle}`} icon={Trash2} onClick={() => { setErreurSuppression(null); setSuppression({ entite: 'niveau', id: niveau.id, nom: niveau.libelle }); }} />
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Modal
        ouvert={formulaireOuvert}
        onFermer={() => setEntite(null)}
        titre={titreModal}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEntite(null)}>Annuler</Button>
            <Button type="submit" form="form-referentiel" loading={enCours}>
              {enEdition ? 'Enregistrer' : 'Créer'}
            </Button>
          </>
        }
      >
        <form id="form-referentiel" onSubmit={soumettre} noValidate className="space-y-4">
          {entite === 'cycle' ? (
            <div className="grid gap-4 sm:grid-cols-[140px_minmax(0,1fr)]">
              <Input label="Code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="COL" maxLength={20} autoFocus />
              <Input label="Libellé" value={libelle} onChange={(e) => setLibelle(e.target.value)} placeholder="Collège" maxLength={80} />
            </div>
          ) : null}
          {entite === 'niveau' ? (
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_110px_170px]">
              <Input label="Libellé" value={libelle} onChange={(e) => setLibelle(e.target.value)} placeholder="6e" maxLength={60} autoFocus />
              <Input label="Ordre" type="number" min={0} max={99} value={ordre} onChange={(e) => setOrdre(e.target.value)} placeholder="auto" />
              <Select label="Cycle" value={cycleId} onChange={(e) => setCycleId(e.target.value)}>
                {cycles.map((cycle) => (
                  <option key={cycle.id} value={cycle.id}>{cycle.code} — {cycle.libelle}</option>
                ))}
              </Select>
            </div>
          ) : null}
          {entite === 'serie' ? (
            <div className="grid gap-4 sm:grid-cols-[120px_minmax(0,1fr)_180px]">
              <Input label="Code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="D" maxLength={20} autoFocus />
              <Input label="Libellé" value={libelle} onChange={(e) => setLibelle(e.target.value)} placeholder="Sciences" maxLength={80} />
              <Select label="Niveau" value={niveauId} onChange={(e) => setNiveauId(e.target.value)}>
                {niveaux.map((niveau) => (
                  <option key={niveau.id} value={niveau.id}>{niveau.libelle}</option>
                ))}
              </Select>
            </div>
          ) : null}
          {erreur ? <Alert>{erreur}</Alert> : null}
        </form>
      </Modal>

      <Modal
        ouvert={suppression !== null}
        onFermer={() => setSuppression(null)}
        titre={`Supprimer ${suppression?.nom ?? 'cet élément'} ?`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setSuppression(null)}>Annuler</Button>
            <Button
              variant="danger"
              icon={Trash2}
              loading={supprimerCycle.isPending || supprimerNiveau.isPending || supprimerSerie.isPending}
              onClick={() => void confirmerSuppression()}
            >
              Supprimer
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-ink-2">
          Suppression définitive. Un {suppression?.entite === 'serie' ? 'série' : suppression?.entite === 'cycle' ? 'cycle' : 'niveau'} encore lié à des
          niveaux, des séries ou des classes ne peut pas être supprimé.
        </p>
        {erreurSuppression ? <div className="mt-3"><Alert>{erreurSuppression}</Alert></div> : null}
      </Modal>
    </div>
  );
}
