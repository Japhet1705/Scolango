import { useState, type FormEvent } from 'react';
import { BadgePercent, Plus, RotateCcw, X } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useCreerRemise, useEleves, useModifierRemise, useRemises } from '@/lib/queries';
import { formatDate, formatMontant, nomComplet } from '@/lib/format';
import type { ClasseItem } from '@/lib/types';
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
  Table,
  Td,
  Th,
} from '@/components/ui';

function RemiseModal({ classes, onFermer }: { classes: ClasseItem[]; onFermer: () => void }) {
  const creer = useCreerRemise();
  const [classeId, setClasseId] = useState(classes[0]?.id ?? '');
  const [eleveId, setEleveId] = useState('');
  const [type, setType] = useState<'montant' | 'pourcentage'>('montant');
  const [valeur, setValeur] = useState('');
  const [motif, setMotif] = useState('');
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreurGlobale, setErreurGlobale] = useState<string | null>(null);

  const eleves = useEleves({ page: 1, pageSize: 100, classeId: classeId || undefined });

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    const locaux: Record<string, string> = {};
    if (!eleveId) locaux.eleveId = 'Choisissez un élève.';
    const nombre = Number(valeur);
    if (!valeur.trim() || !Number.isFinite(nombre) || nombre <= 0) {
      locaux.valeur = 'Saisissez une valeur supérieure à zéro.';
    } else if (type === 'pourcentage' && nombre > 100) {
      locaux.valeur = 'Un pourcentage ne peut pas dépasser 100.';
    }
    if (motif.trim().length < 3) locaux.motif = 'Le motif est requis (3 caractères minimum).';
    setErreurs(locaux);
    setErreurGlobale(null);
    if (Object.keys(locaux).length > 0) return;

    try {
      await creer.mutateAsync({ eleveId, type, valeur: nombre, motif: motif.trim() });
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
      titre="Accorder une remise"
      description="Une remise active est déduite du montant dû (plafonnée au total facturé)."
      footer={
        <>
          <Button variant="secondary" onClick={onFermer}>
            Annuler
          </Button>
          <Button type="submit" form="form-remise" icon={BadgePercent} loading={creer.isPending}>
            Accorder la remise
          </Button>
        </>
      }
    >
      <form id="form-remise" onSubmit={soumettre} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Classe"
            value={classeId}
            onChange={(evenement) => {
              setClasseId(evenement.target.value);
              setEleveId('');
            }}
          >
            {classes.map((classe) => (
              <option key={classe.id} value={classe.id}>
                {classe.nom} · {classe.effectif} élève{classe.effectif > 1 ? 's' : ''}
              </option>
            ))}
          </Select>
          <div>
            <Select
              label="Élève"
              value={eleveId}
              onChange={(evenement) => setEleveId(evenement.target.value)}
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

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Type de remise"
            value={type}
            onChange={(evenement) => setType(evenement.target.value as 'montant' | 'pourcentage')}
          >
            <option value="montant">Montant forfaitaire (FCFA)</option>
            <option value="pourcentage">Pourcentage du total facturé</option>
          </Select>
          <Input
            label={type === 'pourcentage' ? 'Pourcentage (%)' : 'Montant (FCFA)'}
            type="number"
            min={0}
            max={type === 'pourcentage' ? 100 : undefined}
            step={type === 'pourcentage' ? 0.5 : 1}
            inputMode="decimal"
            value={valeur}
            onChange={(evenement) => setValeur(evenement.target.value)}
            placeholder={type === 'pourcentage' ? '20' : '50 000'}
            error={erreurs.valeur}
          />
        </div>

        <Input
          label="Motif"
          value={motif}
          onChange={(evenement) => setMotif(evenement.target.value)}
          placeholder="Bourse d’excellence, réduction fratrie…"
          maxLength={200}
          error={erreurs.motif}
        />

        {erreurGlobale ? <Alert>{erreurGlobale}</Alert> : null}
      </form>
    </Modal>
  );
}

/** Remises accordées aux élèves : liste, création (finance.gerer) et activation/désactivation. */
export function RemisesPanel({ classes, peutGerer }: { classes: ClasseItem[]; peutGerer: boolean }) {
  const [classeFiltre, setClasseFiltre] = useState('');
  const [actifFiltre, setActifFiltre] = useState('');
  const [formulaire, setFormulaire] = useState(false);
  const [erreurAction, setErreurAction] = useState<string | null>(null);

  const remises = useRemises({ classeId: classeFiltre || undefined, actif: actifFiltre || undefined });
  const modifier = useModifierRemise();

  const data = remises.data;
  const lignes = data?.data ?? [];
  const filtresActifs = Boolean(classeFiltre || actifFiltre);

  async function basculer(id: string, actif: boolean) {
    setErreurAction(null);
    try {
      await modifier.mutateAsync({ id, actif });
    } catch (err) {
      setErreurAction(err instanceof ApiError ? err.message : 'Mise à jour impossible. Réessayez.');
    }
  }

  return (
    <div className="space-y-4">
      <Card padded={false}>
        <div className="flex flex-wrap items-end justify-between gap-3 p-4">
          <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-2">
            <Select
              label="Classe"
              value={classeFiltre}
              onChange={(evenement) => setClasseFiltre(evenement.target.value)}
            >
              <option value="">Toutes les classes</option>
              {classes.map((classe) => (
                <option key={classe.id} value={classe.id}>
                  {classe.nom}
                </option>
              ))}
            </Select>
            <Select
              label="Statut"
              value={actifFiltre}
              onChange={(evenement) => setActifFiltre(evenement.target.value)}
            >
              <option value="">Toutes</option>
              <option value="true">Actives</option>
              <option value="false">Inactives</option>
            </Select>
          </div>
          {peutGerer ? (
            <Button icon={Plus} onClick={() => setFormulaire(true)}>
              Nouvelle remise
            </Button>
          ) : null}
        </div>
        {lignes.length > 0 ? (
          <div className="flex flex-wrap items-center gap-x-3 border-t border-line px-4 py-2 text-[12px] text-muted">
            <span>
              {lignes.length} remise{lignes.length > 1 ? 's' : ''}
              {filtresActifs ? ' sur la sélection' : ''}
            </span>
          </div>
        ) : null}
      </Card>

      {erreurAction ? <Alert>{erreurAction}</Alert> : null}

      <Card padded={false}>
        {remises.isError ? (
          <ErrorState
            message={remises.error instanceof ApiError ? remises.error.message : 'Remises indisponibles.'}
            onRetry={() => void remises.refetch()}
          />
        ) : remises.isLoading || !data ? (
          <div className="space-y-3 p-5" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-9" />
            ))}
          </div>
        ) : lignes.length === 0 ? (
          <EmptyState
            icon={BadgePercent}
            title="Aucune remise"
            description={
              filtresActifs
                ? 'Aucune remise ne correspond à ces filtres.'
                : 'Les bourses, réductions fratrie et gestes commerciaux accordés apparaîtront ici.'
            }
            action={
              peutGerer ? (
                <Button icon={Plus} onClick={() => setFormulaire(true)}>
                  Nouvelle remise
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Élève</Th>
                <Th className="hidden md:table-cell">Classe</Th>
                <Th className="text-right">Remise</Th>
                <Th>Motif</Th>
                <Th className="hidden lg:table-cell">Accordée par</Th>
                <Th className="hidden lg:table-cell">Date</Th>
                <Th>Statut</Th>
                {peutGerer ? <Th className="text-right">Action</Th> : null}
              </tr>
            </thead>
            <tbody>
              {lignes.map((remise) => (
                <tr key={remise.id} className="transition-colors hover:bg-surface-2/40">
                  <Td>
                    <p className="font-medium text-ink">{nomComplet(remise.eleve)}</p>
                    <p className="font-mono text-[10.5px] text-muted">{remise.eleve.matricule}</p>
                  </Td>
                  <Td className="hidden md:table-cell">
                    <span className="text-[12.5px] text-ink-2">{remise.classe?.nom ?? '—'}</span>
                  </Td>
                  <Td className="text-right font-mono text-[12.5px] font-medium whitespace-nowrap text-ink tabular">
                    {remise.type === 'pourcentage' ? `${remise.valeur} %` : formatMontant(remise.valeur)}
                  </Td>
                  <Td>
                    <span className="text-[12.5px] leading-snug text-ink-2">{remise.motif}</span>
                  </Td>
                  <Td className="hidden lg:table-cell">
                    <span className="text-[12px] text-muted">
                      {remise.autorisePar ? nomComplet(remise.autorisePar) : '—'}
                    </span>
                  </Td>
                  <Td className="hidden lg:table-cell whitespace-nowrap">
                    <span className="text-[12px] text-muted">{formatDate(remise.createdAt)}</span>
                  </Td>
                  <Td>
                    {remise.actif ? <Badge tone="ok">Active</Badge> : <Badge tone="neutral">Inactive</Badge>}
                  </Td>
                  {peutGerer ? (
                    <Td className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={remise.actif ? X : RotateCcw}
                        loading={modifier.isPending && modifier.variables?.id === remise.id}
                        onClick={() => void basculer(remise.id, !remise.actif)}
                      >
                        {remise.actif ? 'Désactiver' : 'Réactiver'}
                      </Button>
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {formulaire ? <RemiseModal classes={classes} onFermer={() => setFormulaire(false)} /> : null}
    </div>
  );
}
