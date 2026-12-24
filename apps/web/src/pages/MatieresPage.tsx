import { useState, type FormEvent } from 'react';
import { BookOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { can } from '@scolango/domain';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCreerMatiere, useMatieres, useModifierMatiere, useSupprimerMatiere } from '@/lib/queries';
import type { MatiereItem } from '@/lib/types';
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
  PageHeader,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';

export function MatieresPage() {
  const { auth } = useAuth();
  const peutEcrire = auth.status === 'auth' && can(auth.user.role, 'matieres.ecrire');
  const { data, isLoading, isError, refetch } = useMatieres();
  const creer = useCreerMatiere();
  const modifier = useModifierMatiere();
  const supprimer = useSupprimerMatiere();

  const [formulaireOuvert, setFormulaireOuvert] = useState(false);
  const [enEdition, setEnEdition] = useState<MatiereItem | null>(null);
  const [code, setCode] = useState('');
  const [nom, setNom] = useState('');
  const [groupe, setGroupe] = useState('');
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreurGlobale, setErreurGlobale] = useState<string | null>(null);

  const [aSupprimer, setASupprimer] = useState<MatiereItem | null>(null);
  const [erreurSuppression, setErreurSuppression] = useState<string | null>(null);

  function ouvrirCreation() {
    setEnEdition(null);
    setCode('');
    setNom('');
    setGroupe('');
    setErreurs({});
    setErreurGlobale(null);
    setFormulaireOuvert(true);
  }

  function ouvrirEdition(matiere: MatiereItem) {
    setEnEdition(matiere);
    setCode(matiere.code);
    setNom(matiere.nom);
    setGroupe(matiere.groupe ?? '');
    setErreurs({});
    setErreurGlobale(null);
    setFormulaireOuvert(true);
  }

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    const erreursLocales: Record<string, string> = {};
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,14}$/.test(code.trim())) {
      erreursLocales.code = '2 à 15 caractères : lettres, chiffres, - ou _.';
    }
    if (nom.trim().length < 2) erreursLocales.nom = 'Le nom est requis (2 caractères minimum).';
    setErreurs(erreursLocales);
    setErreurGlobale(null);
    if (Object.keys(erreursLocales).length > 0) return;

    const payload = { code: code.trim().toUpperCase(), nom: nom.trim(), groupe: groupe.trim() || null };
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
          setErreurs(champs);
        }
      } else {
        setErreurGlobale('Enregistrement impossible. Réessayez.');
      }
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

  const matieres = data?.data ?? [];
  const utilisees = matieres.filter((m) => m.utilisations > 0).length;

  return (
    <div>
      <PageHeader
        eyebrow="Scolarité"
        title="Matières"
        description={
          data
            ? `${matieres.length} matière${matieres.length > 1 ? 's' : ''} au référentiel · ${utilisees} utilisée${utilisees > 1 ? 's' : ''} par au moins une classe`
            : 'Chargement du référentiel…'
        }
        actions={
          peutEcrire ? (
            <Button icon={Plus} onClick={ouvrirCreation}>
              Nouvelle matière
            </Button>
          ) : undefined
        }
      />

      <Card padded={false}>
        {isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-9" />
            ))}
          </div>
        ) : matieres.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="Aucune matière"
            description="Ajoutez les matières enseignées dans l’établissement pour pouvoir les affecter aux classes."
            action={
              peutEcrire ? (
                <Button icon={Plus} onClick={ouvrirCreation}>
                  Nouvelle matière
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Code</Th>
                <Th>Matière</Th>
                <Th className="hidden md:table-cell">Groupe</Th>
                <Th>Classes</Th>
                {peutEcrire ? <Th className="text-right">Actions</Th> : null}
              </tr>
            </thead>
            <tbody>
              {matieres.map((matiere) => (
                <tr key={matiere.id} className="transition-colors hover:bg-surface-2/50">
                  <Td>
                    <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11.5px] text-ink-2">
                      {matiere.code}
                    </span>
                  </Td>
                  <Td>
                    <span className="font-medium text-ink">{matiere.nom}</span>
                  </Td>
                  <Td className="hidden md:table-cell">
                    <span className="text-[12.5px] text-muted">{matiere.groupe ?? '—'}</span>
                  </Td>
                  <Td>
                    {matiere.utilisations > 0 ? (
                      <Badge tone="neutral">
                        {matiere.classes} classe{matiere.classes > 1 ? 's' : ''}
                      </Badge>
                    ) : (
                      <span className="text-[12.5px] text-muted">Non utilisée</span>
                    )}
                  </Td>
                  {peutEcrire ? (
                    <Td className="text-right whitespace-nowrap">
                      <IconButton label={`Modifier ${matiere.nom}`} icon={Pencil} onClick={() => ouvrirEdition(matiere)} />
                      <IconButton
                        label={`Supprimer ${matiere.nom}`}
                        icon={Trash2}
                        onClick={() => {
                          setErreurSuppression(null);
                          setASupprimer(matiere);
                        }}
                      />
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
        onFermer={() => setFormulaireOuvert(false)}
        titre={enEdition ? `Modifier ${enEdition.nom}` : 'Nouvelle matière'}
        description="Le code sert aux bulletins et aux imports ; il est affiché en majuscules."
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormulaireOuvert(false)}>
              Annuler
            </Button>
            <Button type="submit" form="form-matiere" loading={creer.isPending || modifier.isPending}>
              {enEdition ? 'Enregistrer' : 'Créer la matière'}
            </Button>
          </>
        }
      >
        <form id="form-matiere" onSubmit={soumettre} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[140px_minmax(0,1fr)]">
            <Input
              label="Code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="MAT"
              error={erreurs.code}
              maxLength={15}
              autoFocus
            />
            <Input
              label="Nom de la matière"
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              placeholder="Mathématiques"
              error={erreurs.nom}
              maxLength={80}
            />
          </div>
          <Input
            label="Groupe (facultatif)"
            value={groupe}
            onChange={(e) => setGroupe(e.target.value)}
            placeholder="Sciences"
            maxLength={40}
          />
          {erreurGlobale ? <Alert>{erreurGlobale}</Alert> : null}
        </form>
      </Modal>

      <Modal
        ouvert={aSupprimer !== null}
        onFermer={() => setASupprimer(null)}
        titre={`Supprimer ${aSupprimer?.nom ?? 'la matière'} ?`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setASupprimer(null)}>
              Annuler
            </Button>
            <Button variant="danger" icon={Trash2} loading={supprimer.isPending} onClick={() => void confirmerSuppression()}>
              Supprimer
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-ink-2">
          Cette action est définitive. Une matière utilisée par une classe ou un créneau horaire ne peut
          pas être supprimée : retirez-la d’abord des classes concernées.
        </p>
        {aSupprimer && aSupprimer.utilisations > 0 ? (
          <p className="mt-2 text-[12.5px] text-amber">
            Cette matière est actuellement utilisée dans {aSupprimer.classes} classe
            {aSupprimer.classes > 1 ? 's' : ''}.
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
