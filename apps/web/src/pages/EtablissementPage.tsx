import { useState, type FormEvent } from 'react';
import { Building2, CreditCard, Mail, MapPin, Phone, Save } from 'lucide-react';
import { can } from '@scolango/domain';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { useEtablissement, useModifierEcole } from '@/lib/queries';
import { formatDate } from '@/lib/format';
import type { EtablissementInfo } from '@/lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  ErrorState,
  Input,
  PageHeader,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { ReferentielPanel } from '@/components/etablissement/ReferentielPanel';
import { AssetsEcolePanel } from '@/components/etablissement/AssetsEcolePanel';
import { ParametresEcolePanel } from '@/components/etablissement/ParametresEcolePanel';
import { AffectationsPanel } from '@/components/etablissement/AffectationsPanel';

function Ligne({ label, valeur }: { label: string; valeur: string }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-line py-2.5 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <dt className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">{label}</dt>
      <dd className="text-[13.5px] text-ink-2 sm:text-right">{valeur}</dd>
    </div>
  );
}

function IdentiteForm({ ecole }: { ecole: EtablissementInfo['ecole'] }) {
  const modifier = useModifierEcole();
  const [nom, setNom] = useState(ecole.nom);
  const [adresse, setAdresse] = useState(ecole.adresse ?? '');
  const [ville, setVille] = useState(ecole.ville ?? '');
  const [pays, setPays] = useState(ecole.pays);
  const [devise, setDevise] = useState(ecole.devise);
  const [telephone, setTelephone] = useState(ecole.telephone ?? '');
  const [email, setEmail] = useState(ecole.email ?? '');
  const [dateCartes, setDateCartes] = useState(ecole.dateCartes ?? '');
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    setErreur(null);
    setMessage(null);
    if (nom.trim().length < 2) {
      setErreur('Le nom de l’établissement est requis (2 caractères minimum).');
      return;
    }
    if (devise.trim().length < 2) {
      setErreur('La devise est requise (ex. FCFA, XOF, EUR).');
      return;
    }
    try {
      await modifier.mutateAsync({
        nom: nom.trim(),
        adresse: adresse.trim() || null,
        ville: ville.trim() || null,
        pays: pays.trim() || ecole.pays,
        devise: devise.trim().toUpperCase(),
        telephone: telephone.trim() || null,
        email: email.trim() || null,
        dateCartes: dateCartes || null,
      });
      setMessage('Paramètres enregistrés.');
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Enregistrement impossible. Réessayez.');
    }
  }

  return (
    <form onSubmit={soumettre} noValidate className="space-y-4">
      <Input label="Nom de l’établissement" value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} />
      <Input label="Adresse" value={adresse} onChange={(e) => setAdresse(e.target.value)} maxLength={200} placeholder="Quartier, rue…" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Ville" value={ville} onChange={(e) => setVille(e.target.value)} maxLength={80} />
        <Input label="Pays" value={pays} onChange={(e) => setPays(e.target.value)} maxLength={80} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Devise"
          value={devise}
          onChange={(e) => setDevise(e.target.value)}
          maxLength={8}
          hint="Devise des montants (FCFA, XOF, EUR…)."
        />
        <Input label="Téléphone" value={telephone} onChange={(e) => setTelephone(e.target.value)} maxLength={40} />
      </div>
      <Input label="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} />
      <Input
        label="Date des cartes scolaires"
        type="date"
        value={dateCartes}
        onChange={(e) => setDateCartes(e.target.value)}
        hint="Date imprimée sur les cartes scolaires (« Émise le … »)."
      />
      {message ? <Alert tone="warn">{message}</Alert> : null}
      {erreur ? <Alert>{erreur}</Alert> : null}
      <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-[12px] text-muted">
          Nom, coordonnées et devise figurent sur les bulletins, reçus et cartes.
        </p>
        <Button type="submit" icon={Save} loading={modifier.isPending}>
          Enregistrer
        </Button>
      </div>
    </form>
  );
}

export function EtablissementPage() {
  const { auth } = useAuth();
  const { data, isLoading, isError, refetch } = useEtablissement();
  const peutGerer = auth.status === 'auth' && can(auth.user.role, 'etablissement.gerer');

  if (isLoading) {
    return (
      <div>
        <PageHeader eyebrow="Administration" title="Établissement" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-[340px]" />
          <Skeleton className="h-[340px]" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div>
        <PageHeader eyebrow="Administration" title="Établissement" />
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  }

  const { ecole, annees, anneeActive } = data;
  const statutAnnee = (annee: (typeof annees)[number]) =>
    annee.active ? (
      <Badge tone="ok">Active</Badge>
    ) : annee.clotureeLe ? (
      <Badge tone="neutral">Clôturée</Badge>
    ) : (
      <Badge tone="warn">Inactive</Badge>
    );

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Établissement"
        description="Identité de l’école — imprimée sur les bulletins, reçus et cartes — et référentiel pédagogique : cycles, niveaux et séries."
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <Card
          className="lg:col-span-5"
          title="Identité de l’établissement"
          description={peutGerer ? 'Ces informations figurent sur tous les documents officiels.' : undefined}
        >
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-md bg-accent-soft text-accent">
              <Building2 size={19} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-ink">{ecole.nom}</p>
              <p className="font-mono text-[11.5px] text-muted">{ecole.slug}</p>
            </div>
          </div>

          {peutGerer ? (
            <IdentiteForm ecole={ecole} />
          ) : (
            <>
              <dl>
                <Ligne label="Adresse" valeur={[ecole.adresse, ecole.ville].filter(Boolean).join(', ') || '—'} />
                <Ligne label="Pays" valeur={ecole.pays} />
                <Ligne label="Devise" valeur={ecole.devise} />
                <Ligne label="Téléphone" valeur={ecole.telephone ?? '—'} />
                <Ligne label="E-mail" valeur={ecole.email ?? '—'} />
                <Ligne label="Date des cartes" valeur={ecole.dateCartes ? formatDate(ecole.dateCartes) : '—'} />
              </dl>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-[12px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={12} aria-hidden="true" /> {ecole.ville ?? '—'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Phone size={12} aria-hidden="true" /> {ecole.telephone ?? '—'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Mail size={12} aria-hidden="true" /> {ecole.email ?? '—'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CreditCard size={12} aria-hidden="true" /> Montants en {ecole.devise}
                </span>
              </div>
            </>
          )}
        </Card>

        <Card
          className="lg:col-span-7"
          title="Années scolaires"
          description={`${annees.length} année${annees.length > 1 ? 's' : ''} enregistrée${annees.length > 1 ? 's' : ''}${anneeActive ? ` · année active : ${anneeActive.libelle}` : ''}`}
          padded={false}
        >
          <Table>
            <thead>
              <tr>
                <Th>Libellé</Th>
                <Th>Début</Th>
                <Th>Fin</Th>
                <Th>Statut</Th>
              </tr>
            </thead>
            <tbody>
              {annees.map((annee) => (
                <tr key={annee.id}>
                  <Td>
                    <span className="font-mono text-[12.5px] font-medium text-ink">{annee.libelle}</span>
                  </Td>
                  <Td>
                    <span className="text-[12.5px] text-muted">{formatDate(annee.dateDebut)}</span>
                  </Td>
                  <Td>
                    <span className="text-[12.5px] text-muted">{formatDate(annee.dateFin)}</span>
                  </Td>
                  <Td>{statutAnnee(annee)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <div className="flex items-start gap-2.5 border-t border-line px-5 py-3.5 text-[12.5px] text-muted">
            <p>
              Les périodes (trimestres / semestres) et leurs dates de conseil se paramètrent dans
              Notes &amp; bulletins → Périodes. La clôture et l’ouverture d’une année se font depuis Pilotage.
            </p>
          </div>
        </Card>
      </div>

      <div className="mt-4">
        <AssetsEcolePanel ecole={ecole} peutGerer={peutGerer} />
      </div>

      <div className="mt-4">
        <ParametresEcolePanel parametres={ecole.parametres} peutGerer={peutGerer} />
      </div>

      <div className="mt-4">
        <AffectationsPanel parametres={ecole.parametres} peutGerer={peutGerer} />
      </div>

      <div className="mt-6">
        <h2 className="mb-1 text-[15px] font-semibold tracking-[-0.01em] text-ink">Référentiel pédagogique</h2>
        <p className="mb-3 text-[12.5px] text-muted">
          Cycles, niveaux et séries de l’établissement — utilisés par les classes, les bulletins et les statistiques.
        </p>
        <ReferentielPanel peutGerer={peutGerer} />
      </div>
    </div>
  );
}
