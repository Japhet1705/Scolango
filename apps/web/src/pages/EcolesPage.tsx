import { useState, type FormEvent } from 'react';
import { Check, Copy, Plus, School } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useCreerEcole, useEcoles } from '@/lib/queries';
import { formatDate } from '@/lib/format';
import type { CreerEcoleResponse } from '@/lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  PageHeader,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';

/** Transforme un nom d'établissement en code (slug) valide. */
function slugifier(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/**
 * Gestion multi-établissements (P6.5 — lot 6, L6.8) : réservée au super
 * administrateur (permission `ecoles.gerer`). Liste les écoles du groupe et
 * permet d'en créer une nouvelle (année active + compte administrateur).
 */
export function EcolesPage() {
  const requete = useEcoles();
  const creer = useCreerEcole();
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouche, setSlugTouche] = useState(false);
  const [ville, setVille] = useState('');
  const [pays, setPays] = useState("Côte d'Ivoire");
  const [devise, setDevise] = useState('XOF');
  const [telephone, setTelephone] = useState('');
  const [email, setEmail] = useState('');
  const [anneeLibelle, setAnneeLibelle] = useState('2026-2027');
  const [anneeDebut, setAnneeDebut] = useState('');
  const [anneeFin, setAnneeFin] = useState('');
  const [adminNom, setAdminNom] = useState('');
  const [adminPrenom, setAdminPrenom] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [creation, setCreation] = useState<CreerEcoleResponse | null>(null);
  const [copie, setCopie] = useState(false);

  function ouvrir() {
    setNom('');
    setSlug('');
    setSlugTouche(false);
    setVille('');
    setPays("Côte d'Ivoire");
    setDevise('XOF');
    setTelephone('');
    setEmail('');
    setAnneeLibelle('2026-2027');
    setAnneeDebut('');
    setAnneeFin('');
    setAdminNom('');
    setAdminPrenom('');
    setAdminEmail('');
    setErreur(null);
    setCreation(null);
    setCopie(false);
    setOuvert(true);
  }

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    setErreur(null);
    if (nom.trim().length < 2) {
      setErreur('Le nom de l’établissement est requis.');
      return;
    }
    if (!/^[a-z0-9-]{2,60}$/.test(slug.trim())) {
      setErreur('Code établissement invalide (2 à 60 caractères : minuscules, chiffres, tirets).');
      return;
    }
    if (!anneeLibelle.trim() || !anneeDebut || !anneeFin) {
      setErreur('Renseignez le libellé et les dates de l’année scolaire.');
      return;
    }
    if (anneeFin <= anneeDebut) {
      setErreur('La date de fin doit suivre la date de début.');
      return;
    }
    if (adminNom.trim().length < 2 || adminPrenom.trim().length < 2 || !adminEmail.includes('@')) {
      setErreur('Renseignez le nom, le prénom et un e-mail valide pour l’administrateur.');
      return;
    }
    try {
      const reponse = await creer.mutateAsync({
        nom: nom.trim(),
        slug: slug.trim(),
        ville: ville.trim() || undefined,
        pays: pays.trim() || undefined,
        devise: devise.trim() || undefined,
        telephone: telephone.trim() || undefined,
        email: email.trim() || undefined,
        annee: { libelle: anneeLibelle.trim(), dateDebut: anneeDebut, dateFin: anneeFin },
        admin: { nom: adminNom.trim(), prenom: adminPrenom.trim(), email: adminEmail.trim() },
      });
      setCreation(reponse);
      setCopie(false);
      setOuvert(false);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Création impossible. Réessayez.');
    }
  }

  async function copierIdentifiants() {
    if (!creation) return;
    const texte = [
      `Établissement : ${creation.ecole.nom}`,
      `Code établissement : ${creation.ecole.slug}`,
      `E-mail : ${creation.admin.email}`,
      `Mot de passe : ${creation.admin.motDePasseGenere}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(texte);
      setCopie(true);
    } catch {
      setCopie(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Écoles"
        description="Établissements du groupe : activité et création d’une nouvelle école avec son année scolaire active et son compte administrateur."
        actions={
          <Button icon={Plus} onClick={ouvrir}>
            Nouvelle école
          </Button>
        }
      />

      {requete.isError ? (
        <Card>
          <ErrorState message="Impossible de charger la liste des établissements." onRetry={() => void requete.refetch()} />
        </Card>
      ) : requete.isLoading ? (
        <Card padded={false}>
          <div className="space-y-3 p-5" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        </Card>
      ) : (requete.data?.data.length ?? 0) === 0 ? (
        <Card>
          <EmptyState icon={School} title="Aucun établissement" description="Créez la première école du groupe." />
        </Card>
      ) : (
        <Card padded={false}>
          <Table>
            <thead>
              <tr>
                <Th>Établissement</Th>
                <Th>Ville</Th>
                <Th>Devise</Th>
                <Th>Année active</Th>
                <Th className="text-right">Élèves</Th>
                <Th className="text-right">Utilisateurs</Th>
                <Th>Créée le</Th>
              </tr>
            </thead>
            <tbody>
              {requete.data!.data.map((ecole) => (
                <tr key={ecole.id}>
                  <Td>
                    <p className="font-medium text-ink">{ecole.nom}</p>
                    <p className="font-mono text-[11px] text-muted">{ecole.slug}</p>
                  </Td>
                  <Td className="text-ink-2">{ecole.ville ?? '—'}</Td>
                  <Td className="text-ink-2">{ecole.devise}</Td>
                  <Td>
                    {ecole.anneeActive ? (
                      <span className="font-mono text-[12.5px] text-ink">{ecole.anneeActive.libelle}</span>
                    ) : (
                      <Badge tone="warn">Aucune</Badge>
                    )}
                  </Td>
                  <Td className="text-right tabular">{ecole.nbEleves}</Td>
                  <Td className="text-right tabular">{ecole.nbUtilisateurs}</Td>
                  <Td className="text-[12.5px] text-muted">{formatDate(ecole.createdAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}

      <Modal
        ouvert={ouvert}
        onFermer={() => setOuvert(false)}
        large
        titre="Nouvelle école"
        description="L’école, son année scolaire active et le compte administrateur sont créés en une seule opération."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOuvert(false)}>
              Annuler
            </Button>
            <Button type="submit" form="form-ecole" loading={creer.isPending}>
              Créer l’établissement
            </Button>
          </>
        }
      >
        <form id="form-ecole" onSubmit={soumettre} noValidate className="space-y-5">
          <fieldset className="space-y-3">
            <legend className="mb-1 text-[12px] font-semibold tracking-wide text-ink-2 uppercase">Établissement</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Nom de l’établissement"
                value={nom}
                onChange={(e) => {
                  setNom(e.target.value);
                  if (!slugTouche) setSlug(slugifier(e.target.value));
                }}
                placeholder="Collège Les Palmiers"
                maxLength={120}
                autoFocus
              />
              <Input
                label="Code établissement (connexion)"
                value={slug}
                onChange={(e) => {
                  setSlugTouche(true);
                  setSlug(slugifier(e.target.value));
                }}
                placeholder="college-les-palmiers"
                hint="Utilisé pour se connecter avec le même e-mail dans plusieurs écoles."
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Input label="Ville" value={ville} onChange={(e) => setVille(e.target.value)} maxLength={80} />
              <Input label="Pays" value={pays} onChange={(e) => setPays(e.target.value)} maxLength={80} />
              <Input label="Devise" value={devise} onChange={(e) => setDevise(e.target.value.toUpperCase())} maxLength={8} placeholder="XOF" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Téléphone" value={telephone} onChange={(e) => setTelephone(e.target.value)} maxLength={40} />
              <Input label="E-mail de l’établissement" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} />
            </div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="mb-1 text-[12px] font-semibold tracking-wide text-ink-2 uppercase">Année scolaire active</legend>
            <div className="grid gap-4 sm:grid-cols-3">
              <Input label="Libellé" value={anneeLibelle} onChange={(e) => setAnneeLibelle(e.target.value)} placeholder="2026-2027" maxLength={20} />
              <Input label="Début" type="date" value={anneeDebut} onChange={(e) => setAnneeDebut(e.target.value)} />
              <Input label="Fin" type="date" value={anneeFin} onChange={(e) => setAnneeFin(e.target.value)} />
            </div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="mb-1 text-[12px] font-semibold tracking-wide text-ink-2 uppercase">Administrateur de l’école</legend>
            <div className="grid gap-4 sm:grid-cols-3">
              <Input label="Prénom" value={adminPrenom} onChange={(e) => setAdminPrenom(e.target.value)} maxLength={80} />
              <Input label="Nom" value={adminNom} onChange={(e) => setAdminNom(e.target.value)} maxLength={80} />
              <Input label="E-mail" type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} maxLength={120} />
            </div>
            <p className="text-[12px] text-muted">
              Un mot de passe temporaire est généré et affiché une seule fois après la création.
            </p>
          </fieldset>

          {erreur ? <Alert>{erreur}</Alert> : null}
        </form>
      </Modal>

      <Modal
        ouvert={creation !== null}
        onFermer={() => setCreation(null)}
        titre="Établissement créé"
        footer={
          <>
            <Button variant="secondary" icon={copie ? Check : Copy} onClick={() => void copierIdentifiants()}>
              {copie ? 'Copié' : 'Copier les identifiants'}
            </Button>
            <Button onClick={() => setCreation(null)}>Fermer</Button>
          </>
        }
      >
        {creation ? (
          <div className="space-y-4">
            <p className="text-[13px] leading-relaxed text-ink-2">
              <span className="font-semibold text-ink">{creation.ecole.nom}</span> est créé avec l’année active{' '}
              <span className="font-mono">{creation.annee.libelle}</span>. Transmettez ces identifiants à l’administrateur —
              le mot de passe ne sera plus affiché ensuite.
            </p>
            <dl className="space-y-2 rounded-lg border border-line bg-paper/60 p-4 text-[13px]">
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-muted">Code établissement</dt>
                <dd className="font-mono font-medium text-ink">{creation.ecole.slug}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-muted">E-mail</dt>
                <dd className="font-mono font-medium text-ink">{creation.admin.email}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-muted">Mot de passe temporaire</dt>
                <dd className="font-mono font-semibold text-accent">{creation.admin.motDePasseGenere}</dd>
              </div>
            </dl>
            <p className="text-[12px] text-muted">
              L’administrateur complète ensuite son établissement (identité, logo, barèmes, cycles, niveaux, matières) depuis
              l’écran Établissement.
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
