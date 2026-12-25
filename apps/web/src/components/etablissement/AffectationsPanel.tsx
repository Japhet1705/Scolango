import { useMemo, useState } from 'react';
import { UserCog } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useModifierParametresEcole, useReferentiel } from '@/lib/queries';
import type { ParametresEcole } from '@/lib/types';
import {
  Alert,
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

/**
 * Enseignants par défaut : pour chaque niveau, l'enseignant proposé
 * automatiquement pour chaque matière dans le formulaire de classe.
 */
export function AffectationsPanel({
  parametres,
  peutGerer,
}: {
  parametres: ParametresEcole;
  peutGerer: boolean;
}) {
  const referentiel = useReferentiel();
  const modifier = useModifierParametresEcole();
  const [niveauChoisi, setNiveauChoisi] = useState('');
  /** Copie de travail `niveauId:matiereId → enseignantId` ; null = aucune modification en cours. */
  const [modifiees, setModifiees] = useState<Record<string, string> | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const enregistrees = useMemo(() => {
    const carte: Record<string, string> = {};
    for (const affectation of parametres.affectations ?? []) {
      carte[`${affectation.niveauId}:${affectation.matiereId}`] = affectation.enseignantId;
    }
    return carte;
  }, [parametres.affectations]);
  const carte = modifiees ?? enregistrees;

  if (referentiel.isLoading) {
    return (
      <Card title="Enseignants par défaut (matière × niveau)">
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </div>
      </Card>
    );
  }
  if (referentiel.isError || !referentiel.data) {
    return (
      <Card title="Enseignants par défaut (matière × niveau)">
        <ErrorState onRetry={() => void referentiel.refetch()} />
      </Card>
    );
  }

  const { niveaux, matieres, enseignants } = referentiel.data;
  const niveau = niveaux.find((n) => n.id === niveauChoisi) ?? niveaux[0] ?? null;

  function choisir(niveauId: string, matiereId: string, enseignantId: string) {
    const suite = { ...carte };
    const cle = `${niveauId}:${matiereId}`;
    if (enseignantId) suite[cle] = enseignantId;
    else delete suite[cle];
    setModifiees(suite);
    setMessage(null);
  }

  async function enregistrer() {
    if (!modifiees) return;
    setErreur(null);
    setMessage(null);
    const affectations = Object.entries(modifiees).flatMap(([cle, enseignantId]) => {
      const [niveauId, matiereId] = cle.split(':');
      return niveauId && matiereId ? [{ niveauId, matiereId, enseignantId }] : [];
    });
    try {
      await modifier.mutateAsync({ ...parametres, affectations });
      setModifiees(null);
      setMessage('Affectations par défaut enregistrées.');
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Enregistrement impossible. Réessayez.');
    }
  }

  const nbDefinis = niveau
    ? matieres.filter((matiere) => Boolean(carte[`${niveau.id}:${matiere.id}`])).length
    : 0;

  return (
    <Card
      title="Enseignants par défaut (matière × niveau)"
      description="Pré-remplissent l’enseignant de chaque matière quand on crée une classe de ce niveau."
      actions={
        peutGerer ? (
          <div className="flex items-center gap-2">
            {modifiees ? (
              <Button variant="ghost" size="sm" onClick={() => { setModifiees(null); setErreur(null); }}>
                Annuler
              </Button>
            ) : null}
            <Button
              size="sm"
              disabled={!modifiees}
              loading={modifier.isPending}
              onClick={() => void enregistrer()}
            >
              Enregistrer
            </Button>
          </div>
        ) : undefined
      }
      padded={false}
    >
      {niveaux.length === 0 || matieres.length === 0 ? (
        <EmptyState
          icon={UserCog}
          title="Référentiel incomplet"
          description="Créez d’abord des niveaux et des matières (sections ci-dessous) pour définir les enseignants par défaut."
        />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
            <div className="w-56">
              <Select
                label="Niveau"
                value={niveau?.id ?? ''}
                onChange={(evenement) => {
                  setNiveauChoisi(evenement.target.value);
                  setMessage(null);
                }}
                disabled={!peutGerer}
              >
                {niveaux.map((element) => (
                  <option key={element.id} value={element.id}>
                    {element.cycle.libelle} · {element.libelle}
                  </option>
                ))}
              </Select>
            </div>
            {niveau ? (
              <p className="pb-2 text-[12.5px] text-muted">
                <span className="font-semibold text-ink">{nbDefinis}</span> matière{nbDefinis > 1 ? 's' : ''} sur{' '}
                {matieres.length} avec un enseignant par défaut pour ce niveau.
              </p>
            ) : null}
          </div>

          {enseignants.length === 0 ? (
            <EmptyState
              icon={UserCog}
              title="Aucun enseignant actif"
              description="Ajoutez des comptes enseignants (Utilisateurs) pour pouvoir les affecter."
            />
          ) : niveau ? (
            <Table>
              <thead>
                <tr>
                  <Th>Matière</Th>
                  <Th>Enseignant par défaut</Th>
                </tr>
              </thead>
              <tbody>
                {matieres.map((matiere) => {
                  const valeur = carte[`${niveau.id}:${matiere.id}`] ?? '';
                  return (
                    <tr key={matiere.id}>
                      <Td>
                        <span className="font-medium text-ink">{matiere.nom}</span>
                        <span className="ml-2 font-mono text-[11px] text-muted">{matiere.code}</span>
                      </Td>
                      <Td>
                        <select
                          value={valeur}
                          disabled={!peutGerer}
                          onChange={(evenement) => choisir(niveau.id, matiere.id, evenement.target.value)}
                          aria-label={`Enseignant par défaut de ${matiere.nom} en ${niveau.libelle}`}
                          className="h-8 w-full max-w-[280px] rounded-md border border-line-strong bg-surface px-2 text-[12.5px] text-ink disabled:opacity-50"
                        >
                          <option value="">Aucun</option>
                          {enseignants.map((enseignant) => (
                            <option key={enseignant.id} value={enseignant.id}>
                              {enseignant.prenom} {enseignant.nom}
                              {enseignant.specialite ? ` · ${enseignant.specialite}` : ''}
                            </option>
                          ))}
                        </select>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          ) : null}

          {message || erreur ? (
            <div className="border-t border-line px-5 py-3">
              {erreur ? (
                <Alert>{erreur}</Alert>
              ) : (
                <p className="text-[12.5px] text-accent">{message}</p>
              )}
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}
