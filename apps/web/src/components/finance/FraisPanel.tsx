import { useState, type FormEvent } from 'react';
import { CalendarRange, Pencil, Plus, Trash2 } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useFraisClasses, useModifierFrais } from '@/lib/queries';
import {
  formatDate,
  formatMontant,
  libelleStatutEcheance,
} from '@/lib/format';
import type { FraisClasseItem } from '@/lib/types';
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
  Skeleton,
} from '@/components/ui';
import { TONS_ECHEANCE } from './statuts';

interface LigneEcheance {
  libelle: string;
  montant: string;
  dateLimite: string;
}

function FraisModal({
  classe,
  devise,
  onFermer,
}: {
  classe: FraisClasseItem;
  devise: string;
  onFermer: () => void;
}) {
  const modifier = useModifierFrais();
  const [montantInscription, setMontantInscription] = useState(
    String(classe.frais?.montantInscription ?? 0),
  );
  const [montantScolarite, setMontantScolarite] = useState(
    String(classe.frais?.montantScolarite ?? 0),
  );
  const [echeances, setEcheances] = useState<LigneEcheance[]>(
    classe.echeances.map((echeance) => ({
      libelle: echeance.libelle,
      montant: String(echeance.montant),
      dateLimite: echeance.dateLimite,
    })),
  );
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreurGlobale, setErreurGlobale] = useState<string | null>(null);

  const scolarite = Number(montantScolarite) || 0;
  const sommeEcheances = echeances.reduce((somme, echeance) => somme + (Number(echeance.montant) || 0), 0);
  const ecart = scolarite - sommeEcheances;

  function modifierLigne(index: number, champ: keyof LigneEcheance, valeur: string) {
    setEcheances((actuelles) =>
      actuelles.map((ligne, i) => (i === index ? { ...ligne, [champ]: valeur } : ligne)),
    );
  }

  function ajouterEcheance() {
    setEcheances((actuelles) => [
      ...actuelles,
      {
        libelle: actuelles.length === 0 ? '1re tranche' : `${actuelles.length + 1}e tranche`,
        montant: ecart > 0 ? String(ecart) : '0',
        dateLimite: '',
      },
    ]);
  }

  function repartirEnTrois() {
    if (scolarite <= 0) return;
    const base = Math.floor(scolarite / 3);
    const reste = scolarite - base * 3;
    const datesExistantes = echeances.map((echeance) => echeance.dateLimite);
    setEcheances([
      { libelle: '1re tranche', montant: String(base + reste), dateLimite: datesExistantes[0] ?? '' },
      { libelle: '2e tranche', montant: String(base), dateLimite: datesExistantes[1] ?? '' },
      { libelle: '3e tranche', montant: String(base), dateLimite: datesExistantes[2] ?? '' },
    ]);
  }

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    const locaux: Record<string, string> = {};
    const inscription = Number(montantInscription);
    const scolariteValeur = Number(montantScolarite);
    if (!montantInscription.trim() || !Number.isFinite(inscription) || inscription < 0) {
      locaux.montantInscription = 'Montant invalide (0 ou plus).';
    }
    if (!montantScolarite.trim() || !Number.isFinite(scolariteValeur) || scolariteValeur < 0) {
      locaux.montantScolarite = 'Montant invalide (0 ou plus).';
    }
    if (echeances.length > 0) {
      echeances.forEach((ligne, index) => {
        if (ligne.libelle.trim().length === 0) locaux[`echeance-${index}-libelle`] = 'Libellé requis.';
        const montant = Number(ligne.montant);
        if (!ligne.montant.trim() || !Number.isFinite(montant) || montant < 0) {
          locaux[`echeance-${index}-montant`] = 'Montant invalide.';
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(ligne.dateLimite)) locaux[`echeance-${index}-dateLimite`] = 'Date requise.';
      });
      if (Object.keys(locaux).length === 0 && Math.abs(scolariteValeur - sommeEcheances) > 0.005) {
        locaux.echeances = 'La somme des échéances doit être égale au montant de la scolarité.';
      }
    }
    setErreurs(locaux);
    setErreurGlobale(null);
    if (Object.keys(locaux).length > 0) return;

    try {
      await modifier.mutateAsync({
        classeId: classe.id,
        montantInscription: inscription,
        montantScolarite: scolariteValeur,
        ...(echeances.length > 0
          ? {
              echeances: echeances.map((ligne) => ({
                libelle: ligne.libelle.trim(),
                montant: Number(ligne.montant),
                dateLimite: ligne.dateLimite,
              })),
            }
          : {}),
      });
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
      titre={classe.frais ? `Frais — ${classe.nom}` : `Définir les frais — ${classe.nom}`}
      description={`${classe.niveau.libelle}${classe.serie ? ` · série ${classe.serie.code}` : ''} · ${classe.effectif} élève${classe.effectif > 1 ? 's' : ''} · Les montants s’appliquent à toute la classe.`}
      footer={
        <>
          <Button variant="secondary" onClick={onFermer}>
            Annuler
          </Button>
          <Button type="submit" form="form-frais" loading={modifier.isPending}>
            Enregistrer les frais
          </Button>
        </>
      }
    >
      <form id="form-frais" onSubmit={soumettre} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label={`Frais d’inscription (${devise === 'XOF' ? 'FCFA' : devise})`}
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={montantInscription}
            onChange={(evenement) => setMontantInscription(evenement.target.value)}
            error={erreurs.montantInscription}
          />
          <Input
            label={`Scolarité annuelle (${devise === 'XOF' ? 'FCFA' : devise})`}
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={montantScolarite}
            onChange={(evenement) => setMontantScolarite(evenement.target.value)}
            error={erreurs.montantScolarite}
          />
        </div>

        <div className="rounded-md border border-line bg-paper px-3 py-2 text-[12.5px] text-ink-2">
          Total facturé :{' '}
          <span className="font-mono font-semibold text-ink tabular">
            {formatMontant((Number(montantInscription) || 0) + scolarite, devise)}
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] font-medium text-ink-2">Échéancier de la scolarité</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" type="button" onClick={repartirEnTrois} disabled={scolarite <= 0}>
                Répartir en 3 tranches
              </Button>
              <Button variant="secondary" size="sm" type="button" icon={Plus} onClick={ajouterEcheance}>
                Ajouter une échéance
              </Button>
            </div>
          </div>

          {echeances.length === 0 ? (
            <p className="rounded-md border border-dashed border-line px-3 py-3 text-[12.5px] text-muted">
              Aucune échéance : la scolarité est due en un seul versement. Ajoutez des échéances pour
              échelonner les paiements.
            </p>
          ) : (
            <div className="space-y-2">
              {echeances.map((ligne, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_120px_150px_36px]">
                  <Input
                    aria-label={`Libellé de l’échéance ${index + 1}`}
                    value={ligne.libelle}
                    onChange={(evenement) => modifierLigne(index, 'libelle', evenement.target.value)}
                    placeholder="1re tranche"
                    maxLength={60}
                    error={erreurs[`echeance-${index}-libelle`]}
                  />
                  <Input
                    aria-label={`Montant de l’échéance ${index + 1}`}
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={ligne.montant}
                    onChange={(evenement) => modifierLigne(index, 'montant', evenement.target.value)}
                    error={erreurs[`echeance-${index}-montant`]}
                  />
                  <Input
                    aria-label={`Date limite de l’échéance ${index + 1}`}
                    type="date"
                    value={ligne.dateLimite}
                    onChange={(evenement) => modifierLigne(index, 'dateLimite', evenement.target.value)}
                    error={erreurs[`echeance-${index}-dateLimite`]}
                  />
                  <div className="flex items-start justify-end pt-0.5">
                    <IconButton
                      label={`Retirer l’échéance ${index + 1}`}
                      icon={Trash2}
                      onClick={() =>
                        setEcheances((actuelles) => actuelles.filter((_, i) => i !== index))
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {erreurs.echeances ? <Alert>{erreurs.echeances}</Alert> : null}

          {echeances.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line px-3 py-2 text-[12.5px]">
              <span className="text-muted">
                Somme des échéances :{' '}
                <span className="font-mono text-ink tabular">{formatMontant(sommeEcheances, devise)}</span> / scolarité{' '}
                <span className="font-mono text-ink tabular">{formatMontant(scolarite, devise)}</span>
              </span>
              {Math.abs(ecart) <= 0.005 ? (
                <Badge tone="ok">Équilibré</Badge>
              ) : ecart > 0 ? (
                <Badge tone="warn">Reste {formatMontant(ecart, devise)} à répartir</Badge>
              ) : (
                <Badge tone="danger">Dépassement de {formatMontant(-ecart, devise)}</Badge>
              )}
            </div>
          ) : null}

          <p className="text-[11.5px] leading-snug text-muted">
            Une échéance qui porte déjà des paiements ne peut pas être supprimée (elle peut être
            modifiée). Les présences, notes et paiements existants ne sont pas affectés.
          </p>
        </div>

        {erreurGlobale ? <Alert>{erreurGlobale}</Alert> : null}
      </form>
    </Modal>
  );
}

/** Frais et échéanciers par classe : lecture pour tous, modification avec finance.gerer. */
export function FraisPanel({ peutGerer }: { peutGerer: boolean }) {
  const frais = useFraisClasses();
  const [classeEditee, setClasseEditee] = useState<FraisClasseItem | null>(null);

  const data = frais.data;
  const devise = data?.devise ?? 'XOF';
  const classes = data?.classes ?? [];

  if (frais.isError) {
    return (
      <Card>
        <ErrorState
          message={frais.error instanceof ApiError ? frais.error.message : 'Frais indisponibles.'}
          onRetry={() => void frais.refetch()}
        />
      </Card>
    );
  }
  if (frais.isLoading || !data) {
    return (
      <div className="grid gap-4 xl:grid-cols-2" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-56" />
        ))}
      </div>
    );
  }
  if (classes.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={CalendarRange}
          title="Aucune classe"
          description="Créez une classe pour définir ses frais et son échéancier."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-[12.5px] text-muted">
        Année scolaire {data.annee?.libelle ?? '—'} · {classes.length} classe{classes.length > 1 ? 's' : ''}. Les
        montants sont annuels et s’appliquent à tous les élèves inscrits dans la classe.
      </p>

      <div className="grid gap-4 xl:grid-cols-2">
        {classes.map((classe) => (
          <Card key={classe.id} padded={false}>
            <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-3">
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-ink">{classe.nom}</p>
                <p className="mt-0.5 text-[12px] text-muted">
                  {classe.niveau.libelle}
                  {classe.serie ? ` · série ${classe.serie.code}` : ''} · {classe.effectif} élève
                  {classe.effectif > 1 ? 's' : ''}
                </p>
              </div>
              {peutGerer ? (
                <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setClasseEditee(classe)}>
                  {classe.frais ? 'Modifier' : 'Définir les frais'}
                </Button>
              ) : null}
            </div>

            {classe.frais ? (
              <>
                <div className="grid grid-cols-3 gap-px border-b border-line bg-line">
                  <div className="bg-surface px-4 py-3">
                    <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Inscription</p>
                    <p className="mt-1 font-mono text-[14px] font-semibold text-ink tabular">
                      {formatMontant(classe.frais.montantInscription, devise)}
                    </p>
                  </div>
                  <div className="bg-surface px-4 py-3">
                    <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Scolarité</p>
                    <p className="mt-1 font-mono text-[14px] font-semibold text-ink tabular">
                      {formatMontant(classe.frais.montantScolarite, devise)}
                    </p>
                  </div>
                  <div className="bg-surface px-4 py-3">
                    <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Total annuel</p>
                    <p className="mt-1 font-mono text-[14px] font-semibold text-ink tabular">
                      {formatMontant(classe.frais.facture, devise)}
                    </p>
                  </div>
                </div>
                {classe.echeances.length === 0 ? (
                  <p className="px-5 py-4 text-[12.5px] text-muted">
                    Aucun échéancier n’est défini : la scolarité est due en un seul versement.
                  </p>
                ) : (
                  <ul className="divide-y divide-line">
                    {classe.echeances.map((echeance) => (
                      <li
                        key={echeance.id}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-[12.5px]"
                      >
                        <span className="min-w-[130px] flex-1 font-medium text-ink">{echeance.libelle}</span>
                        <span className="w-[104px] shrink-0 text-muted">{formatDate(echeance.dateLimite)}</span>
                        <span className="font-mono text-ink-2 tabular">
                          {formatMontant(echeance.paye, devise)} / {formatMontant(echeance.montant, devise)}
                        </span>
                        <span className="ml-auto">
                          <Badge tone={TONS_ECHEANCE[echeance.statut]}>
                            {libelleStatutEcheance(echeance.statut)}
                          </Badge>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <p className="px-5 py-4 text-[12.5px] text-muted">
                Aucun frais n’est encore défini pour cette classe.
              </p>
            )}
          </Card>
        ))}
      </div>

      {classeEditee ? (
        <FraisModal
          key={classeEditee.id}
          classe={classeEditee}
          devise={devise}
          onFermer={() => setClasseEditee(null)}
        />
      ) : null}
    </div>
  );
}
