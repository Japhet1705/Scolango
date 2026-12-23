import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft, UserPlus } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useClasses, useCreerEleve, useReferentiel } from '@/lib/queries';
import type { CreerElevePayload } from '@/lib/types';
import { formatMontant, nomComplet } from '@/lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LienBouton,
  PageHeader,
  Select,
  Skeleton,
} from '@/components/ui';

const LIENS_TUTEUR = ['Père', 'Mère', 'Tuteur', 'Tutrice', 'Autre'];

export function NouvelElevePage() {
  const navigate = useNavigate();
  const { data: classesData, isLoading, isError, refetch } = useClasses();
  const { data: ref } = useReferentiel();
  const creer = useCreerEleve();

  const [nom, setNom] = useState('');
  const [prenom, setPrenom] = useState('');
  const [sexe, setSexe] = useState('');
  const [dateNaissance, setDateNaissance] = useState('');
  const [lieuNaissance, setLieuNaissance] = useState('');
  const [telephone, setTelephone] = useState('');
  const [adresse, setAdresse] = useState('');

  const [classeId, setClasseId] = useState('');

  const [tNom, setTNom] = useState('');
  const [tPrenom, setTPrenom] = useState('');
  const [tLien, setTLien] = useState('Père');
  const [tTelephone, setTTelephone] = useState('');
  const [tEmail, setTEmail] = useState('');

  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreurGlobale, setErreurGlobale] = useState<string | null>(null);

  const aujourdHui = new Date().toISOString().slice(0, 10);
  const anneeId = classesData?.anneeScolaireId ?? '';
  const anneeLibelle = ref?.annees.find((a) => a.id === anneeId)?.libelle ?? '';
  const classes = useMemo(() => classesData?.data ?? [], [classesData]);
  const classeChoisie = classes.find((c) => c.id === classeId) ?? null;
  const tuteurRempli = Boolean(
    tNom.trim() || tPrenom.trim() || tTelephone.trim() || tEmail.trim(),
  );

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    const erreursLocales: Record<string, string> = {};

    if (nom.trim().length < 2) erreursLocales.nom = 'Le nom est requis (2 caractères minimum).';
    if (prenom.trim().length < 2) {
      erreursLocales.prenom = 'Le prénom est requis (2 caractères minimum).';
    }
    if (sexe !== 'M' && sexe !== 'F') erreursLocales.sexe = 'Choisissez le sexe.';
    if (!dateNaissance) {
      erreursLocales.dateNaissance = 'La date de naissance est requise.';
    } else if (dateNaissance > aujourdHui) {
      erreursLocales.dateNaissance = 'La date de naissance ne peut pas être dans le futur.';
    }
    if (!classeId) erreursLocales.classe = 'Choisissez une classe.';

    if (tuteurRempli) {
      if (tNom.trim().length < 2) erreursLocales.tNom = 'Le nom du tuteur est requis.';
      if (tPrenom.trim().length < 2) erreursLocales.tPrenom = 'Le prénom du tuteur est requis.';
      if (tEmail.trim() && !/^\S+@\S+\.\S+$/.test(tEmail.trim())) {
        erreursLocales.tEmail = 'Adresse e-mail invalide.';
      }
    }

    setErreurs(erreursLocales);
    setErreurGlobale(null);
    if (Object.keys(erreursLocales).length > 0) {
      setErreurGlobale('Corrigez les champs signalés avant d’inscrire l’élève.');
      return;
    }

    const payload: CreerElevePayload = {
      nom: nom.trim(),
      prenom: prenom.trim(),
      sexe: sexe === 'F' ? 'F' : 'M',
      dateNaissance,
      ...(lieuNaissance.trim() ? { lieuNaissance: lieuNaissance.trim() } : {}),
      ...(telephone.trim() ? { telephone: telephone.trim() } : {}),
      ...(adresse.trim() ? { adresse: adresse.trim() } : {}),
      ...(tuteurRempli
        ? {
            tuteur: {
              nom: tNom.trim(),
              prenom: tPrenom.trim(),
              lien: tLien,
              ...(tTelephone.trim() ? { telephone: tTelephone.trim() } : {}),
              ...(tEmail.trim() ? { email: tEmail.trim().toLowerCase() } : {}),
            },
          }
        : {}),
      inscription: { classeId, anneeScolaireId: anneeId },
    };

    try {
      const cree = await creer.mutateAsync(payload);
      void navigate({ to: '/eleves/$eleveId', params: { eleveId: cree.id } });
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
        setErreurGlobale('Inscription impossible. Vérifiez votre connexion et réessayez.');
      }
    }
  }

  const actionsEntete = (
    <LienBouton to="/eleves" variant="secondary" icon={ArrowLeft}>
      Retour aux élèves
    </LienBouton>
  );

  if (isLoading) {
    return (
      <div>
        <PageHeader eyebrow="Scolarité" title="Nouvel élève" actions={actionsEntete} />
        <div className="grid gap-4 lg:grid-cols-12">
          <Skeleton className="h-[520px] lg:col-span-8" />
          <Skeleton className="h-[320px] lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (isError || !classesData) {
    return (
      <div>
        <PageHeader eyebrow="Scolarité" title="Nouvel élève" actions={actionsEntete} />
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  }

  if (!anneeId || classes.length === 0) {
    return (
      <div>
        <PageHeader eyebrow="Scolarité" title="Nouvel élève" actions={actionsEntete} />
        <Card>
          <EmptyState
            title="Aucune classe pour l’année active"
            description="Créez d’abord une classe pour pouvoir inscrire un élève."
            action={
              <LienBouton to="/classes/nouvelle" icon={UserPlus}>
                Créer une classe
              </LienBouton>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Scolarité"
        title="Nouvel élève"
        description="Inscrivez un élève dans une classe de l’année active. Le matricule est généré automatiquement."
        actions={actionsEntete}
      />

      <form id="form-eleve" onSubmit={soumettre} noValidate className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <Card title="Identité" description="État civil de l’élève">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Nom"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                placeholder="Kouadio"
                error={erreurs.nom}
                autoFocus
                maxLength={80}
              />
              <Input
                label="Prénom(s)"
                value={prenom}
                onChange={(e) => setPrenom(e.target.value)}
                placeholder="Aya Marie"
                error={erreurs.prenom}
                maxLength={80}
              />
              <Select
                label="Sexe"
                value={sexe}
                onChange={(e) => setSexe(e.target.value)}
                aria-invalid={erreurs.sexe ? true : undefined}
              >
                <option value="">Choisir…</option>
                <option value="F">Fille</option>
                <option value="M">Garçon</option>
              </Select>
              <Input
                label="Date de naissance"
                type="date"
                value={dateNaissance}
                max={aujourdHui}
                onChange={(e) => setDateNaissance(e.target.value)}
                error={erreurs.dateNaissance}
              />
              <Input
                label="Lieu de naissance"
                value={lieuNaissance}
                onChange={(e) => setLieuNaissance(e.target.value)}
                placeholder="Abidjan"
                maxLength={80}
              />
              <Input
                label="Téléphone de l’élève (facultatif)"
                value={telephone}
                onChange={(e) => setTelephone(e.target.value)}
                placeholder="+225 07 00 00 00 00"
                maxLength={30}
              />
              <div className="sm:col-span-2">
                <Input
                  label="Adresse (facultatif)"
                  value={adresse}
                  onChange={(e) => setAdresse(e.target.value)}
                  placeholder="Cocody, Riviera 2, Abidjan"
                  maxLength={200}
                />
              </div>
            </div>
            {erreurs.sexe ? <p className="mt-2 text-[12.5px] text-red">{erreurs.sexe}</p> : null}
          </Card>

          <Card title="Inscription" description="Classe et année scolaire d’entrée">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <p className="text-[13px] font-medium text-ink-2">Année scolaire</p>
                <div className="flex h-10 items-center gap-2 rounded-md border border-line bg-surface-2 px-3 text-[13.5px] text-ink-2">
                  <span className="font-mono">{anneeLibelle || '—'}</span>
                  <Badge tone="accent">active</Badge>
                </div>
              </div>
              <Select
                label="Classe"
                value={classeId}
                onChange={(e) => setClasseId(e.target.value)}
              >
                <option value="">Choisir une classe…</option>
                {classes.map((classe) => (
                  <option key={classe.id} value={classe.id}>
                    {classe.nom} — {classe.effectif}/{classe.capacite ?? '∞'} élèves
                  </option>
                ))}
              </Select>
            </div>
            {erreurs.classe ? (
              <p className="mt-2 text-[12.5px] text-red">{erreurs.classe}</p>
            ) : null}
            {classeChoisie ? (
              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-line pt-3 text-[12.5px] text-muted">
                <span>
                  {classeChoisie.niveau.cycle.libelle} · {classeChoisie.niveau.libelle}
                  {classeChoisie.serie ? ` · série ${classeChoisie.serie.code}` : ''}
                </span>
                <span>
                  Professeur principal :{' '}
                  <span className="text-ink-2">
                    {classeChoisie.profPrincipal ? nomComplet(classeChoisie.profPrincipal) : 'non désigné'}
                  </span>
                </span>
                {classeChoisie.frais ? (
                  <span>
                    Scolarité :{' '}
                    <span className="font-mono text-ink-2">
                      {formatMontant(
                        classeChoisie.frais.montantInscription + classeChoisie.frais.montantScolarite,
                      )}
                    </span>
                  </span>
                ) : null}
              </div>
            ) : null}
          </Card>

          <Card
            title="Tuteur / parent"
            description="Facultatif mais recommandé — premier contact de l’établissement"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Nom du tuteur"
                value={tNom}
                onChange={(e) => setTNom(e.target.value)}
                placeholder="Kouadio"
                error={erreurs.tNom}
                maxLength={80}
              />
              <Input
                label="Prénom du tuteur"
                value={tPrenom}
                onChange={(e) => setTPrenom(e.target.value)}
                placeholder="Brigitte"
                error={erreurs.tPrenom}
                maxLength={80}
              />
              <Select label="Lien avec l’élève" value={tLien} onChange={(e) => setTLien(e.target.value)}>
                {LIENS_TUTEUR.map((lien) => (
                  <option key={lien} value={lien}>
                    {lien}
                  </option>
                ))}
              </Select>
              <Input
                label="Téléphone du tuteur"
                value={tTelephone}
                onChange={(e) => setTTelephone(e.target.value)}
                placeholder="+225 05 00 00 00 00"
                maxLength={30}
              />
              <div className="sm:col-span-2">
                <Input
                  label="E-mail du tuteur (facultatif)"
                  type="email"
                  value={tEmail}
                  onChange={(e) => setTEmail(e.target.value)}
                  placeholder="parent@exemple.ci"
                  error={erreurs.tEmail}
                  maxLength={160}
                />
              </div>
            </div>
            <p className="mt-3 text-[12px] text-muted">
              Laissez ces champs vides si le tuteur n’est pas connu au moment de l’inscription : la
              fiche pourra être complétée plus tard.
            </p>
          </Card>
        </div>

        <div className="lg:col-span-4">
          <Card title="Récapitulatif" className="lg:sticky lg:top-20">
            <dl className="space-y-2 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Élève</dt>
                <dd className="text-right font-medium text-ink">
                  {`${prenom.trim()} ${nom.trim()}`.trim() || '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Classe</dt>
                <dd className="text-right text-ink-2">{classeChoisie?.nom ?? '—'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Année</dt>
                <dd className="font-mono text-ink-2">{anneeLibelle || '—'}</dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-line pt-2">
                <dt className="text-muted">Tuteur</dt>
                <dd className="text-right text-ink-2">
                  {tuteurRempli ? `${tPrenom.trim()} ${tNom.trim()}`.trim() || '—' : 'non renseigné'}
                </dd>
              </div>
            </dl>

            <p className="mt-4 rounded-md border border-line bg-paper px-3 py-2 text-[12px] leading-snug text-muted">
              Le matricule est attribué automatiquement à l’enregistrement (format{' '}
              <code className="font-mono text-ink-2">MAT-AA-NNNN</code>, séquence unique par école).
            </p>

            {erreurGlobale ? (
              <div className="mt-4">
                <Alert>{erreurGlobale}</Alert>
              </div>
            ) : null}

            <div className="mt-4 flex flex-col gap-2">
              <Button type="submit" form="form-eleve" icon={UserPlus} loading={creer.isPending}>
                Inscrire l’élève
              </Button>
              <LienBouton to="/eleves" variant="secondary" className="w-full">
                Annuler
              </LienBouton>
            </div>
          </Card>
        </div>
      </form>
    </div>
  );
}
