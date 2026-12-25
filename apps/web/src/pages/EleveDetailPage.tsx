import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRightLeft,
  CalendarDays,
  CreditCard,
  MapPin,
  Pencil,
  Phone,
  ReceiptText,
  ShieldAlert,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { can } from '@scolango/domain';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  useChangerClasseEleve,
  useChangerStatutEleve,
  useClasses,
  useEleve,
  useInscriptionOptions,
  useReinscrireEleve,
} from '@/lib/queries';
import type { StatutInscription } from '@/lib/types';
import { PerformanceCard } from '@/components/eleves/PerformanceCard';
import {
  formatDate,
  formatDecimal,
  formatMontant,
  libelleDiscipline,
  libelleModePaiement,
  libelleStatutInscription,
  libelleStatutSolde,
  nomComplet,
} from '@/lib/format';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  PageHeader,
  ProgressBar,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
  classesBouton,
  type Tonalite,
} from '@/components/ui';

const TONS_SOLDE: Record<string, Tonalite> = {
  solde: 'ok',
  partiel: 'warn',
  impaye: 'danger',
  trop_percu: 'accent',
};

const STATUTS_INSCRIPTION: StatutInscription[] = ['actif', 'transfere', 'abandon', 'exclu', 'diplome'];

function Meta({
  icone: Icone,
  label,
  valeur,
}: {
  icone: typeof CalendarDays;
  label: string;
  valeur: string;
}) {
  return (
    <div className="flex gap-2.5">
      <Icone size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">{label}</dt>
        <dd className="mt-0.5 text-[13px] leading-snug text-ink-2">{valeur}</dd>
      </div>
    </div>
  );
}

export function EleveDetailPage({ id }: { id: string }) {
  const { auth } = useAuth();
  const peutEcrire = auth.status === 'auth' && can(auth.user.role, 'eleves.ecrire');
  const peutNotes = auth.status === 'auth' && can(auth.user.role, 'notes.lire');
  const { data, isLoading, isError, error, refetch } = useEleve(id);
  const changerStatut = useChangerStatutEleve(id);

  const [statutOuvert, setStatutOuvert] = useState(false);
  const [nouveauStatut, setNouveauStatut] = useState<StatutInscription>('actif');
  const [motifStatut, setMotifStatut] = useState('');
  const [dateSortie, setDateSortie] = useState('');
  const [erreurStatut, setErreurStatut] = useState<string | null>(null);

  // Changement de classe et réinscription (P6)
  const classes = useClasses();
  const changerClasse = useChangerClasseEleve(id);
  const reinscrire = useReinscrireEleve(id);
  const [classeOuverte, setClasseOuverte] = useState(false);
  const [classeCible, setClasseCible] = useState('');
  const [erreurClasse, setErreurClasse] = useState<string | null>(null);
  const [reinscriptionOuverte, setReinscriptionOuverte] = useState(false);
  const [anneeReinscription, setAnneeReinscription] = useState('');
  const [classeReinscription, setClasseReinscription] = useState('');
  const [dateReinscription, setDateReinscription] = useState('');
  const [erreurReinscription, setErreurReinscription] = useState<string | null>(null);
  const optionsInscription = useInscriptionOptions(reinscriptionOuverte ? id : null);

  // Année proposée par défaut à l'ouverture de la réinscription : première année
  // ouverte où l'élève n'est pas encore inscrit.
  useEffect(() => {
    if (!reinscriptionOuverte) return;
    const eligibles = (optionsInscription.data?.annees ?? []).filter((a) => !a.clotureeLe && !a.dejaInscrit);
    if (eligibles.length === 0) return;
    const choix = eligibles.find((a) => a.id === anneeReinscription) ?? eligibles[0]!;
    if (choix.id !== anneeReinscription) {
      setAnneeReinscription(choix.id);
      setClasseReinscription(choix.classes[0]?.id ?? '');
      setDateReinscription(choix.active ? new Date().toISOString().slice(0, 10) : choix.dateDebut.slice(0, 10));
    }
  }, [reinscriptionOuverte, optionsInscription.data, anneeReinscription]);

  const retour = (
    <Link
      to="/eleves"
      className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
    >
      <ArrowLeft size={14} aria-hidden="true" /> Élèves
    </Link>
  );

  if (isLoading) {
    return (
      <div>
        {retour}
        <Skeleton className="mb-4 h-[168px]" />
        <div className="grid gap-4 lg:grid-cols-12">
          <Skeleton className="h-[320px] lg:col-span-8" />
          <Skeleton className="h-[320px] lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    if (error instanceof ApiError && error.status === 404) {
      return (
        <div>
          {retour}
          <Card>
            <EmptyState
              title="Élève introuvable"
              description="Ce dossier n’existe pas ou n’appartient pas à cet établissement."
            />
          </Card>
        </div>
      );
    }
    return (
      <div>
        {retour}
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  }

  const { eleve, inscriptions, tuteurs, finance, discipline, compteurs } = data;
  const inscriptionCourante = inscriptions.find((i) => i.anneeScolaire.active) ?? inscriptions[0] ?? null;
  const statut = inscriptionCourante?.statut ?? 'actif';

  function ouvrirStatut() {
    setNouveauStatut(statut);
    setMotifStatut(inscriptionCourante?.motif ?? '');
    setDateSortie(inscriptionCourante?.dateSortie ? inscriptionCourante.dateSortie.slice(0, 10) : '');
    setErreurStatut(null);
    setStatutOuvert(true);
  }

  async function validerStatut() {
    setErreurStatut(null);
    try {
      await changerStatut.mutateAsync({
        statut: nouveauStatut,
        ...(nouveauStatut !== 'actif'
          ? {
              ...(motifStatut.trim() ? { motif: motifStatut.trim() } : {}),
              ...(dateSortie ? { dateSortie } : {}),
            }
          : {}),
      });
      setStatutOuvert(false);
    } catch (err) {
      setErreurStatut(err instanceof ApiError ? err.message : 'Changement de statut impossible. Réessayez.');
    }
  }

  function ouvrirChangementClasse() {
    setClasseCible(inscriptionCourante?.classe.id ?? '');
    setErreurClasse(null);
    setClasseOuverte(true);
  }

  async function validerChangementClasse() {
    if (!inscriptionCourante || !classeCible) return;
    setErreurClasse(null);
    try {
      await changerClasse.mutateAsync({ inscriptionId: inscriptionCourante.id, classeId: classeCible });
      setClasseOuverte(false);
    } catch (err) {
      setErreurClasse(err instanceof ApiError ? err.message : 'Changement de classe impossible. Réessayez.');
    }
  }

  function ouvrirReinscription() {
    setAnneeReinscription('');
    setClasseReinscription('');
    setDateReinscription('');
    setErreurReinscription(null);
    setReinscriptionOuverte(true);
  }

  function choisirAnneeReinscription(anneeId: string) {
    const annee = (optionsInscription.data?.annees ?? []).find((a) => a.id === anneeId);
    if (!annee) return;
    setAnneeReinscription(anneeId);
    setClasseReinscription(annee.classes[0]?.id ?? '');
    setDateReinscription(annee.active ? new Date().toISOString().slice(0, 10) : annee.dateDebut.slice(0, 10));
  }

  async function validerReinscription() {
    if (!anneeReinscription || !classeReinscription) return;
    setErreurReinscription(null);
    try {
      await reinscrire.mutateAsync({
        anneeScolaireId: anneeReinscription,
        classeId: classeReinscription,
        ...(dateReinscription ? { dateEntree: dateReinscription } : {}),
      });
      setReinscriptionOuverte(false);
    } catch (err) {
      setErreurReinscription(err instanceof ApiError ? err.message : 'Inscription impossible. Réessayez.');
    }
  }

  const anneesOptions = optionsInscription.data?.annees ?? [];
  const anneesEligibles = anneesOptions.filter((a) => !a.clotureeLe && !a.dejaInscrit);
  const anneeChoisie = anneesOptions.find((a) => a.id === anneeReinscription) ?? null;
  const classesActives = classes.data?.data ?? [];
  const changerClassePossible = inscriptionCourante?.anneeScolaire.active === true;

  return (
    <div>
      {retour}

      <PageHeader
        eyebrow="Dossier élève"
        title={nomComplet(eleve)}
        description={
          <>
            <span className="font-mono text-[12.5px]">{eleve.matricule}</span>
            {inscriptionCourante ? ` · ${inscriptionCourante.classe.nom} · ${inscriptionCourante.anneeScolaire.libelle}` : ''}
          </>
        }
        actions={
          <>
            <Link
              to="/eleves/$eleveId/carte"
              params={{ eleveId: id }}
              className={classesBouton('secondary', 'md')}
            >
              <CreditCard size={15} aria-hidden="true" /> Carte scolaire
            </Link>
            {peutEcrire ? (
              <>
                <Link
                  to="/eleves/$eleveId/modifier"
                  params={{ eleveId: id }}
                  className={classesBouton('secondary', 'md')}
                >
                  <Pencil size={15} aria-hidden="true" /> Modifier
                </Link>
                <Button variant="secondary" icon={ArrowRightLeft} onClick={ouvrirStatut}>
                  Changer le statut
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <Card className="mb-4">
        <div className="flex flex-wrap items-start gap-5">
          <Avatar prenom={eleve.prenom} nom={eleve.nom} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[19px] leading-tight font-semibold tracking-[-0.02em] text-ink">
                {nomComplet(eleve)}
              </h2>
              {inscriptionCourante ? <Badge tone="accent">{inscriptionCourante.classe.nom}</Badge> : null}
              <Badge tone={statut === 'actif' ? 'ok' : 'warn'}>{libelleStatutInscription(statut)}</Badge>
              <Badge tone="neutral">{eleve.sexe === 'F' ? 'Fille' : 'Garçon'}</Badge>
            </div>
            <dl className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
              <Meta
                icone={CalendarDays}
                label="Naissance"
                valeur={`${formatDate(eleve.dateNaissance)}${eleve.lieuNaissance ? ` · ${eleve.lieuNaissance}` : ''}`}
              />
              <Meta icone={Phone} label="Téléphone" valeur={eleve.telephone ?? 'Non renseigné'} />
              <Meta icone={MapPin} label="Adresse" valeur={eleve.adresse ?? 'Non renseignée'} />
              <Meta
                icone={ReceiptText}
                label="Activité saisie"
                valeur={`${compteurs.notes} note${compteurs.notes > 1 ? 's' : ''} · ${compteurs.presences} présence${compteurs.presences > 1 ? 's' : ''}`}
              />
            </dl>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Colonne principale */}
        <div className="space-y-4 lg:col-span-8">
          <Card
            title="Scolarité"
            description="Inscriptions et parcours par année"
            padded={false}
            actions={
              peutEcrire ? (
                <div className="flex flex-wrap gap-2">
                  {inscriptionCourante && changerClassePossible ? (
                    <Button variant="secondary" size="sm" icon={ArrowRightLeft} onClick={ouvrirChangementClasse}>
                      Changer de classe
                    </Button>
                  ) : null}
                  <Button variant="secondary" size="sm" icon={UserPlus} onClick={ouvrirReinscription}>
                    Inscrire dans une année
                  </Button>
                </div>
              ) : undefined
            }
          >
            {inscriptions.length === 0 ? (
              <EmptyState title="Aucune inscription" />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Année</Th>
                    <Th>Classe</Th>
                    <Th>Statut</Th>
                    <Th>Entrée</Th>
                    <Th>Décision</Th>
                  </tr>
                </thead>
                <tbody>
                  {inscriptions.map((inscription) => (
                    <tr key={inscription.id}>
                      <Td>
                        <span className="font-mono text-[12.5px] text-ink-2">
                          {inscription.anneeScolaire.libelle}
                        </span>
                        {inscription.anneeScolaire.active ? (
                          <Badge tone="accent" className="ml-2">
                            en cours
                          </Badge>
                        ) : null}
                      </Td>
                      <Td>
                        <span className="font-medium text-ink">{inscription.classe.nom}</span>
                        {inscription.classe.serie ? (
                          <span className="text-muted"> · série {inscription.classe.serie.code}</span>
                        ) : null}
                      </Td>
                      <Td>
                        <Badge tone={inscription.statut === 'actif' ? 'ok' : 'warn'}>
                          {libelleStatutInscription(inscription.statut)}
                        </Badge>
                      </Td>
                      <Td>
                        <span className="text-[12.5px] text-muted">{formatDate(inscription.dateEntree)}</span>
                      </Td>
                      <Td>
                        <span className="text-[12.5px] text-muted">{inscription.decisionFinAnnee ?? '—'}</span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card
            title="Paiements"
            description={finance ? `${finance.paiements.length} écriture${finance.paiements.length > 1 ? 's' : ''} sur l’année` : 'Année active'}
            padded={false}
          >
            {!finance || finance.paiements.length === 0 ? (
              <EmptyState icon={ReceiptText} title="Aucun paiement enregistré" />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Reçu</Th>
                    <Th>Date</Th>
                    <Th>Mode</Th>
                    <Th className="text-right">Montant</Th>
                  </tr>
                </thead>
                <tbody>
                  {finance.paiements.map((paiement) => (
                    <tr key={paiement.id}>
                      <Td>
                        <span className="font-mono text-[12px] text-ink-2">{paiement.recuNumero}</span>
                        {paiement.statut === 'annule' ? (
                          <Badge tone="danger" className="ml-2">
                            annulé
                          </Badge>
                        ) : null}
                      </Td>
                      <Td>
                        <span className="text-[12.5px] text-muted">{formatDate(paiement.datePaiement)}</span>
                      </Td>
                      <Td>
                        <span className="text-[12.5px] text-ink-2">{libelleModePaiement(paiement.mode)}</span>
                      </Td>
                      <Td className="text-right">
                        <span className="font-mono text-[12.5px] text-ink">{formatMontant(paiement.montant)}</span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card title="Discipline" description="Événements récents" padded={false}>
            {discipline.length === 0 ? (
              <EmptyState icon={ShieldAlert} title="Aucun événement disciplinaire" />
            ) : (
              <ul>
                {discipline.map((evenement) => (
                  <li key={evenement.id} className="border-b border-line px-5 py-3 last:border-b-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={evenement.type === 'exclusion' ? 'danger' : 'warn'}>
                        {libelleDiscipline(evenement.type)}
                      </Badge>
                      <span className="text-[12px] text-muted">{formatDate(evenement.date)}</span>
                      {evenement.dureeJours ? (
                        <span className="text-[12px] text-muted">· {evenement.dureeJours} jour(s)</span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-[13px] text-ink-2">{evenement.motif}</p>
                    {evenement.sanction ? (
                      <p className="mt-0.5 text-[12px] text-muted">Sanction : {evenement.sanction}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* Colonne latérale */}
        <div className="space-y-4 lg:col-span-4">
          {peutNotes ? <PerformanceCard eleveId={id} /> : null}
          <Card title="Situation financière" description="Année active, remises déduites">
            {!finance ? (
              <EmptyState title="Pas de frais définis" description="Aucun frais de scolarité n’est paramétré pour cette classe." />
            ) : (
              <>
                <div className="flex items-center justify-between gap-3">
                  <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">Statut</p>
                  <Badge tone={TONS_SOLDE[finance.statut] ?? 'neutral'}>
                    {libelleStatutSolde(finance.statut)}
                  </Badge>
                </div>

                <dl className="mt-3 space-y-2 text-[13px]">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">Inscription</dt>
                    <dd className="font-mono text-ink-2">{formatMontant(finance.montantInscription)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">Scolarité</dt>
                    <dd className="font-mono text-ink-2">{formatMontant(finance.montantScolarite)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">Remises</dt>
                    <dd className="font-mono text-ink-2">− {formatMontant(finance.remises)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2">
                    <dt className="font-medium text-ink">Net à payer</dt>
                    <dd className="font-mono font-medium text-ink">{formatMontant(finance.montantDu)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted">Payé</dt>
                    <dd className="font-mono text-ok">{formatMontant(finance.paye)}</dd>
                  </div>
                </dl>

                <div className="mt-3">
                  <ProgressBar
                    valeur={finance.paye}
                    max={Math.max(finance.montantDu, 1)}
                    label="Progression du paiement"
                  />
                  <p className="mt-1.5 text-[12px] text-muted tabular">
                    {finance.montantDu > 0
                      ? `${formatDecimal(Math.min(100, (finance.paye / finance.montantDu) * 100), 0)} % réglé`
                      : 'Aucun montant dû'}
                    {finance.solde > 0 ? ` · reste ${formatMontant(finance.solde)}` : ''}
                  </p>
                </div>
              </>
            )}
          </Card>

          <Card title="Tuteurs" description={`${tuteurs.length} contact${tuteurs.length > 1 ? 's' : ''}`}>
            {tuteurs.length === 0 ? (
              <EmptyState icon={UserRound} title="Aucun tuteur renseigné" />
            ) : (
              <ul className="space-y-4">
                {tuteurs.map(({ tuteur, prioritaire }) => (
                  <li key={tuteur.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[13.5px] font-medium text-ink">
                        {tuteur.prenom} {tuteur.nom}
                      </p>
                      <Badge tone="neutral">{tuteur.lien}</Badge>
                      {prioritaire ? <Badge tone="accent">prioritaire</Badge> : null}
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-muted">
                      <Phone size={12} aria-hidden="true" />
                      <span className="font-mono">{tuteur.telephone ?? '—'}</span>
                    </p>
                    {tuteur.email ? <p className="mt-0.5 text-[12.5px] text-muted">{tuteur.email}</p> : null}
                    {tuteur.profession ? (
                      <p className="mt-0.5 text-[12px] text-muted">{tuteur.profession}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Modal
        ouvert={statutOuvert}
        onFermer={() => setStatutOuvert(false)}
        titre="Changer le statut de l’inscription"
        description={
          inscriptionCourante
            ? `${inscriptionCourante.classe.nom} · ${inscriptionCourante.anneeScolaire.libelle} — statut actuel : ${libelleStatutInscription(statut)}`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setStatutOuvert(false)}>
              Annuler
            </Button>
            <Button loading={changerStatut.isPending} onClick={() => void validerStatut()}>
              Enregistrer le statut
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Nouveau statut"
            value={nouveauStatut}
            onChange={(e) => setNouveauStatut(e.target.value as StatutInscription)}
          >
            {STATUTS_INSCRIPTION.map((s) => (
              <option key={s} value={s}>
                {libelleStatutInscription(s)}
              </option>
            ))}
          </Select>
          {nouveauStatut !== 'actif' ? (
            <>
              <Input
                label="Date de sortie"
                type="date"
                value={dateSortie}
                onChange={(e) => setDateSortie(e.target.value)}
                hint="Laissez vide pour la date du jour."
              />
              <Input
                label="Motif (facultatif)"
                value={motifStatut}
                onChange={(e) => setMotifStatut(e.target.value)}
                placeholder="Déménagement, changement d’établissement…"
                maxLength={200}
              />
            </>
          ) : (
            <p className="text-[13px] leading-relaxed text-ink-2">
              Réactiver l’inscription efface la date de sortie et le motif : l’élève réapparaît dans les
              effectifs de sa classe.
            </p>
          )}
          {erreurStatut ? <Alert>{erreurStatut}</Alert> : null}
        </div>
      </Modal>

      <Modal
        ouvert={classeOuverte}
        onFermer={() => setClasseOuverte(false)}
        titre="Changer de classe"
        description={
          inscriptionCourante
            ? `Déplacer l’inscription ${inscriptionCourante.classe.nom} · ${inscriptionCourante.anneeScolaire.libelle} vers une autre classe de la même année.`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setClasseOuverte(false)}>
              Annuler
            </Button>
            <Button
              loading={changerClasse.isPending}
              disabled={!classeCible || classeCible === inscriptionCourante?.classe.id}
              onClick={() => void validerChangementClasse()}
            >
              Changer de classe
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Nouvelle classe"
            value={classeCible}
            onChange={(e) => setClasseCible(e.target.value)}
          >
            {classesActives.map((classe) => (
              <option key={classe.id} value={classe.id}>
                {classe.nom}
                {classe.serie ? ` · série ${classe.serie.code}` : ''} ({classe.effectif} élèves)
              </option>
            ))}
          </Select>
          <p className="text-[12.5px] leading-relaxed text-muted">
            Le changement de classe s’applique à l’inscription de l’année active : notes, présences et situation
            financière suivent l’élève dans sa nouvelle classe. Une année clôturée ne peut plus être modifiée.
          </p>
          {erreurClasse ? <Alert>{erreurClasse}</Alert> : null}
        </div>
      </Modal>

      <Modal
        ouvert={reinscriptionOuverte}
        onFermer={() => setReinscriptionOuverte(false)}
        titre="Inscrire dans une année"
        description="Crée une nouvelle inscription pour cet élève dans une année non clôturée où il n’est pas encore inscrit."
        footer={
          <>
            <Button variant="secondary" onClick={() => setReinscriptionOuverte(false)}>
              Annuler
            </Button>
            <Button
              loading={reinscrire.isPending}
              disabled={!anneeReinscription || !classeReinscription || !anneeChoisie || anneeChoisie.clotureeLe !== null}
              onClick={() => void validerReinscription()}
            >
              Inscrire l’élève
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {optionsInscription.isLoading ? (
            <Skeleton className="h-32" />
          ) : optionsInscription.isError ? (
            <Alert>Impossible de charger les années et classes disponibles.</Alert>
          ) : anneesEligibles.length === 0 ? (
            <p className="text-[13px] leading-relaxed text-ink-2">
              Aucune année disponible : l’élève est déjà inscrit sur toutes les années ouvertes (ou toutes les années
              sont clôturées).
            </p>
          ) : (
            <>
              <Select
                label="Année scolaire"
                value={anneeReinscription}
                onChange={(e) => choisirAnneeReinscription(e.target.value)}
              >
                {anneesEligibles.map((annee) => (
                  <option key={annee.id} value={annee.id}>
                    {annee.libelle}
                    {annee.active ? ' · en cours' : ''} ({formatDate(annee.dateDebut)} → {formatDate(annee.dateFin)})
                  </option>
                ))}
              </Select>
              <Select
                label="Classe"
                value={classeReinscription}
                onChange={(e) => setClasseReinscription(e.target.value)}
              >
                {(anneeChoisie?.classes ?? []).map((classe) => (
                  <option key={classe.id} value={classe.id}>
                    {classe.nom}
                    {classe.serie ? ` · série ${classe.serie}` : ''}
                  </option>
                ))}
              </Select>
              <Input
                label="Date d’entrée"
                type="date"
                value={dateReinscription}
                onChange={(e) => setDateReinscription(e.target.value)}
              />
              {anneeChoisie && anneeChoisie.classes.length === 0 ? (
                <Alert tone="warn">Cette année ne contient encore aucune classe : créez-en une depuis l’écran Classes.</Alert>
              ) : null}
              {anneeChoisie?.active ? (
                <p className="text-[12.5px] leading-relaxed text-muted">
                  Inscription dans l’année en cours : elle apparaît immédiatement dans les effectifs de la classe et
                  dans la situation financière (frais de la classe).
                </p>
              ) : null}
            </>
          )}
          {erreurReinscription ? <Alert>{erreurReinscription}</Alert> : null}
        </div>
      </Modal>
    </div>
  );
}
