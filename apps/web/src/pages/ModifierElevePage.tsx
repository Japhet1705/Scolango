import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Save } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useEleve, useModifierEleve } from '@/lib/queries';
import type { EleveDetail, ModifierElevePayload } from '@/lib/types';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Select,
  Skeleton,
  classesBouton,
} from '@/components/ui';

const LIENS_TUTEUR = ['Père', 'Mère', 'Tuteur', 'Tutrice', 'Autre'];

export function ModifierElevePage({ id }: { id: string }) {
  const { data, isLoading, isError, error, refetch } = useEleve(id);

  const retour = (
    <Link
      to="/eleves/$eleveId"
      params={{ eleveId: id }}
      className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
    >
      <ArrowLeft size={14} aria-hidden="true" /> Fiche élève
    </Link>
  );

  if (isLoading) {
    return (
      <div>
        {retour}
        <Skeleton className="mb-4 h-[120px]" />
        <div className="grid gap-4 lg:grid-cols-12">
          <Skeleton className="h-[480px] lg:col-span-8" />
          <Skeleton className="h-[260px] lg:col-span-4" />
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
            <EmptyState title="Élève introuvable" description="Ce dossier n’existe pas ou n’appartient pas à cet établissement." />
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

  return <FormulaireModificationEleve id={id} data={data} />;
}

function FormulaireModificationEleve({ id, data }: { id: string; data: EleveDetail }) {
  const navigate = useNavigate();
  const modifier = useModifierEleve(id);
  const tuteurPrincipal = data.tuteurs[0] ?? null;
  const inscriptionCourante =
    data.inscriptions.find((i) => i.anneeScolaire.active) ?? data.inscriptions[0] ?? null;

  const [nom, setNom] = useState(data.eleve.nom);
  const [prenom, setPrenom] = useState(data.eleve.prenom);
  const [sexe, setSexe] = useState<string>(data.eleve.sexe);
  const [dateNaissance, setDateNaissance] = useState(data.eleve.dateNaissance.slice(0, 10));
  const [lieuNaissance, setLieuNaissance] = useState(data.eleve.lieuNaissance ?? '');
  const [telephone, setTelephone] = useState(data.eleve.telephone ?? '');
  const [adresse, setAdresse] = useState(data.eleve.adresse ?? '');

  const [tNom, setTNom] = useState(tuteurPrincipal?.tuteur.nom ?? '');
  const [tPrenom, setTPrenom] = useState(tuteurPrincipal?.tuteur.prenom ?? '');
  const [tLien, setTLien] = useState(tuteurPrincipal?.tuteur.lien ?? 'Père');
  const [tTelephone, setTTelephone] = useState(tuteurPrincipal?.tuteur.telephone ?? '');
  const [tEmail, setTEmail] = useState(tuteurPrincipal?.tuteur.email ?? '');

  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreurGlobale, setErreurGlobale] = useState<string | null>(null);

  const aujourdHui = new Date().toISOString().slice(0, 10);
  const tuteurRempli = Boolean(tNom.trim() || tPrenom.trim() || tTelephone.trim() || tEmail.trim());

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    const erreursLocales: Record<string, string> = {};
    if (nom.trim().length < 2) erreursLocales.nom = 'Le nom est requis (2 caractères minimum).';
    if (prenom.trim().length < 2) erreursLocales.prenom = 'Le prénom est requis (2 caractères minimum).';
    if (sexe !== 'M' && sexe !== 'F') erreursLocales.sexe = 'Choisissez le sexe.';
    if (!dateNaissance) erreursLocales.dateNaissance = 'La date de naissance est requise.';
    else if (dateNaissance > aujourdHui) erreursLocales.dateNaissance = 'La date de naissance ne peut pas être dans le futur.';
    if (tuteurRempli) {
      if (tNom.trim().length < 2) erreursLocales.tNom = 'Le nom du tuteur est requis.';
      if (tPrenom.trim().length < 2) erreursLocales.tPrenom = 'Le prénom du tuteur est requis.';
      if (tEmail.trim() && !/^\S+@\S+\.\S+$/.test(tEmail.trim())) erreursLocales.tEmail = 'Adresse e-mail invalide.';
    }
    setErreurs(erreursLocales);
    setErreurGlobale(null);
    if (Object.keys(erreursLocales).length > 0) {
      setErreurGlobale('Corrigez les champs signalés avant d’enregistrer.');
      return;
    }

    const payload: ModifierElevePayload = {
      nom: nom.trim(),
      prenom: prenom.trim(),
      sexe: sexe === 'F' ? 'F' : 'M',
      dateNaissance,
      lieuNaissance: lieuNaissance.trim() || null,
      telephone: telephone.trim() || null,
      adresse: adresse.trim() || null,
      ...(tuteurRempli
        ? {
            tuteur: {
              ...(tuteurPrincipal ? { id: tuteurPrincipal.tuteur.id } : {}),
              nom: tNom.trim(),
              prenom: tPrenom.trim(),
              lien: tLien,
              telephone: tTelephone.trim() || null,
              email: tEmail.trim().toLowerCase() || null,
            },
          }
        : {}),
    };

    try {
      await modifier.mutateAsync(payload);
      void navigate({ to: '/eleves/$eleveId', params: { eleveId: id } });
    } catch (err) {
      if (err instanceof ApiError) {
        setErreurGlobale(err.message);
        if (Array.isArray(err.details)) {
          const correspondance: Record<string, string> = {
            nom: 'nom',
            prenom: 'prenom',
            sexe: 'sexe',
            dateNaissance: 'dateNaissance',
            lieuNaissance: 'lieuNaissance',
            telephone: 'telephone',
            adresse: 'adresse',
            'tuteur.nom': 'tNom',
            'tuteur.prenom': 'tPrenom',
            'tuteur.lien': 'tLien',
            'tuteur.telephone': 'tTelephone',
            'tuteur.email': 'tEmail',
          };
          const champs: Record<string, string> = {};
          for (const detail of err.details as Array<{ path?: string | null; message?: string }>) {
            if (!detail.path) continue;
            const cle = correspondance[detail.path];
            if (cle) champs[cle] = detail.message ?? 'Valeur invalide.';
          }
          setErreurs(champs);
        }
      } else {
        setErreurGlobale('Enregistrement impossible. Vérifiez votre connexion et réessayez.');
      }
    }
  }

  return (
    <div>
      <Link
        to="/eleves/$eleveId"
        params={{ eleveId: id }}
        className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
      >
        <ArrowLeft size={14} aria-hidden="true" /> Fiche élève
      </Link>
      <PageHeader
        eyebrow="Dossier élève"
        title={`Modifier ${data.eleve.prenom} ${data.eleve.nom}`}
        description={`Matricule ${data.eleve.matricule} — le matricule et l’inscription ne changent pas ici.`}
        actions={
          <Link to="/eleves/$eleveId" params={{ eleveId: id }} className={classesBouton('secondary', 'md')}>
            Annuler
          </Link>
        }
      />

      <form id="form-eleve-modif" onSubmit={soumettre} noValidate className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <Card title="Identité" description="État civil de l’élève">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Nom" value={nom} onChange={(e) => setNom(e.target.value)} error={erreurs.nom} maxLength={80} />
              <Input label="Prénom(s)" value={prenom} onChange={(e) => setPrenom(e.target.value)} error={erreurs.prenom} maxLength={80} />
              <Select label="Sexe" value={sexe} onChange={(e) => setSexe(e.target.value)}>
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
              <Input label="Lieu de naissance" value={lieuNaissance} onChange={(e) => setLieuNaissance(e.target.value)} placeholder="Abidjan" maxLength={80} />
              <Input label="Téléphone de l’élève (facultatif)" value={telephone} onChange={(e) => setTelephone(e.target.value)} placeholder="+225 07 00 00 00 00" maxLength={30} />
              <div className="sm:col-span-2">
                <Input label="Adresse (facultatif)" value={adresse} onChange={(e) => setAdresse(e.target.value)} placeholder="Cocody, Riviera 2, Abidjan" maxLength={200} />
              </div>
            </div>
            {erreurs.sexe ? <p className="mt-2 text-[12.5px] text-red">{erreurs.sexe}</p> : null}
          </Card>

          <Card
            title="Tuteur / parent"
            description={
              tuteurPrincipal
                ? 'Contact prioritaire de l’établissement — modifiable'
                : 'Aucun tuteur enregistré : renseignez-le ici si besoin'
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Nom du tuteur" value={tNom} onChange={(e) => setTNom(e.target.value)} error={erreurs.tNom} placeholder="Kouadio" maxLength={80} />
              <Input label="Prénom du tuteur" value={tPrenom} onChange={(e) => setTPrenom(e.target.value)} error={erreurs.tPrenom} placeholder="Brigitte" maxLength={80} />
              <Select label="Lien avec l’élève" value={tLien} onChange={(e) => setTLien(e.target.value)}>
                {[...new Set([tLien, ...LIENS_TUTEUR])].map((lien) => (
                  <option key={lien} value={lien}>
                    {lien}
                  </option>
                ))}
              </Select>
              <Input label="Téléphone du tuteur" value={tTelephone} onChange={(e) => setTTelephone(e.target.value)} placeholder="+225 05 00 00 00 00" maxLength={30} />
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
              Laissez tous les champs du tuteur vides pour ne pas modifier son contact.
            </p>
          </Card>
        </div>

        <div className="lg:col-span-4">
          <Card title="Récapitulatif" className="lg:sticky lg:top-20">
            <dl className="space-y-2 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Élève</dt>
                <dd className="text-right font-medium text-ink">{`${prenom.trim()} ${nom.trim()}`.trim() || '—'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Matricule</dt>
                <dd className="font-mono text-ink-2">{data.eleve.matricule}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Classe</dt>
                <dd className="text-right text-ink-2">
                  {inscriptionCourante ? `${inscriptionCourante.classe.nom} · ${inscriptionCourante.anneeScolaire.libelle}` : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-line pt-2">
                <dt className="text-muted">Tuteur</dt>
                <dd className="text-right text-ink-2">
                  {tuteurRempli ? `${tPrenom.trim()} ${tNom.trim()}`.trim() || '—' : 'non renseigné'}
                </dd>
              </div>
            </dl>

            <p className="mt-4 rounded-md border border-line bg-paper px-3 py-2 text-[12px] leading-snug text-muted">
              Pour changer de classe ou mettre fin à l’inscription (transfert, abandon, exclusion), utilisez
              le bouton « Changer le statut » de la fiche élève.
            </p>

            {erreurGlobale ? (
              <div className="mt-4">
                <Alert>{erreurGlobale}</Alert>
              </div>
            ) : null}

            <div className="mt-4 flex flex-col gap-2">
              <Button type="submit" form="form-eleve-modif" icon={Save} loading={modifier.isPending}>
                Enregistrer les modifications
              </Button>
              <Link to="/eleves/$eleveId" params={{ eleveId: id }} className={classesBouton('secondary', 'md')}>
                Annuler
              </Link>
            </div>
          </Card>
        </div>
      </form>
    </div>
  );
}
