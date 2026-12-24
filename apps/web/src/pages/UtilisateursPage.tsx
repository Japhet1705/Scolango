import { useState, type FormEvent } from 'react';
import { Copy, KeyRound, Pencil, Plus, UserCog } from 'lucide-react';
import { can, ROLE_LABELS, ROLES } from '@scolango/domain';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  useCreerUtilisateur,
  useModifierUtilisateur,
  useReinitialiserMotDePasse,
  useUtilisateurs,
} from '@/lib/queries';
import { formatDateHeure, nomComplet } from '@/lib/format';
import type { Role, UtilisateurItem } from '@/lib/types';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
  type Tonalite,
} from '@/components/ui';

const ROLES_ATTRIBUABLES = ROLES.filter((r) => r !== 'superadmin');

function tonRole(role: string): Tonalite {
  if (role === 'admin' || role === 'directeur' || role === 'superadmin') return 'accent';
  if (role === 'parent' || role === 'eleve') return 'warn';
  return 'neutral';
}

export function UtilisateursPage() {
  const { auth } = useAuth();
  const peutGerer = auth.status === 'auth' && can(auth.user.role, 'utilisateurs.gerer');
  const { data, isLoading, isError, refetch } = useUtilisateurs();
  const creer = useCreerUtilisateur();
  const modifier = useModifierUtilisateur();
  const reinitialiser = useReinitialiserMotDePasse();

  const [formOuvert, setFormOuvert] = useState(false);
  const [enEdition, setEnEdition] = useState<UtilisateurItem | null>(null);
  const [nom, setNom] = useState('');
  const [prenom, setPrenom] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('enseignant');
  const [specialite, setSpecialite] = useState('');
  const [telephone, setTelephone] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [actif, setActif] = useState(true);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreurGlobale, setErreurGlobale] = useState<string | null>(null);

  const [motDePasseAffiche, setMotDePasseAffiche] = useState<{ email: string; motDePasse: string } | null>(null);
  const [copie, setCopie] = useState(false);

  const [aReinitialiser, setAReinitialiser] = useState<UtilisateurItem | null>(null);
  const [erreurReinit, setErreurReinit] = useState<string | null>(null);

  function ouvrirCreation() {
    setEnEdition(null);
    setNom('');
    setPrenom('');
    setEmail('');
    setRole('enseignant');
    setSpecialite('');
    setTelephone('');
    setMotDePasse('');
    setActif(true);
    setErreurs({});
    setErreurGlobale(null);
    setFormOuvert(true);
  }

  function ouvrirEdition(utilisateur: UtilisateurItem) {
    setEnEdition(utilisateur);
    setNom(utilisateur.nom);
    setPrenom(utilisateur.prenom);
    setEmail(utilisateur.email);
    setRole(utilisateur.role);
    setSpecialite(utilisateur.specialite ?? '');
    setTelephone(utilisateur.telephone ?? '');
    setMotDePasse('');
    setActif(utilisateur.actif);
    setErreurs({});
    setErreurGlobale(null);
    setFormOuvert(true);
  }

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    const erreursLocales: Record<string, string> = {};
    if (nom.trim().length < 2) erreursLocales.nom = 'Le nom est requis (2 caractères minimum).';
    if (prenom.trim().length < 2) erreursLocales.prenom = 'Le prénom est requis (2 caractères minimum).';
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) erreursLocales.email = 'Adresse e-mail invalide.';
    if (!enEdition && motDePasse.trim() && motDePasse.trim().length < 8) {
      erreursLocales.motDePasse = '8 caractères minimum.';
    }
    setErreurs(erreursLocales);
    setErreurGlobale(null);
    if (Object.keys(erreursLocales).length > 0) return;

    try {
      if (enEdition) {
        await modifier.mutateAsync({
          id: enEdition.id,
          email: email.trim().toLowerCase(),
          nom: nom.trim(),
          prenom: prenom.trim(),
          role,
          specialite: specialite.trim() || null,
          telephone: telephone.trim() || null,
          actif,
        });
        setFormOuvert(false);
      } else {
        const cree = await creer.mutateAsync({
          email: email.trim().toLowerCase(),
          nom: nom.trim(),
          prenom: prenom.trim(),
          role,
          specialite: specialite.trim() || null,
          telephone: telephone.trim() || null,
          ...(motDePasse.trim() ? { motDePasse: motDePasse.trim() } : {}),
        });
        setFormOuvert(false);
        if (cree.motDePasseGenere) {
          setCopie(false);
          setMotDePasseAffiche({ email: cree.email, motDePasse: cree.motDePasseGenere });
        }
      }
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

  async function confirmerReinitialisation() {
    if (!aReinitialiser) return;
    setErreurReinit(null);
    try {
      const resultat = await reinitialiser.mutateAsync(aReinitialiser.id);
      setCopie(false);
      setMotDePasseAffiche({ email: aReinitialiser.email, motDePasse: resultat.motDePasse });
      setAReinitialiser(null);
    } catch (err) {
      setErreurReinit(err instanceof ApiError ? err.message : 'Réinitialisation impossible. Réessayez.');
    }
  }

  async function copierMotDePasse() {
    if (!motDePasseAffiche) return;
    try {
      await navigator.clipboard.writeText(motDePasseAffiche.motDePasse);
      setCopie(true);
      setTimeout(() => setCopie(false), 2000);
    } catch {
      setCopie(false);
    }
  }

  const utilisateurs = data?.data ?? [];
  const enseignants = utilisateurs.filter((u) => u.role === 'enseignant').length;
  const actifs = utilisateurs.filter((u) => u.actif).length;

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Utilisateurs"
        description={
          data
            ? `${utilisateurs.length} compte${utilisateurs.length > 1 ? 's' : ''} · ${enseignants} enseignant${enseignants > 1 ? 's' : ''} · ${actifs} actif${actifs > 1 ? 's' : ''}`
            : 'Chargement des comptes…'
        }
        actions={
          peutGerer ? (
            <Button icon={Plus} onClick={ouvrirCreation}>
              Nouvel utilisateur
            </Button>
          ) : undefined
        }
      />

      <Card padded={false}>
        {isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-9" />
            ))}
          </div>
        ) : utilisateurs.length === 0 ? (
          <EmptyState icon={UserCog} title="Aucun utilisateur" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Utilisateur</Th>
                <Th>Rôle</Th>
                <Th className="hidden lg:table-cell">Spécialité</Th>
                <Th className="hidden md:table-cell">Téléphone</Th>
                <Th className="hidden xl:table-cell">Dernier accès</Th>
                <Th>Statut</Th>
                {peutGerer ? <Th className="text-right">Actions</Th> : null}
              </tr>
            </thead>
            <tbody>
              {utilisateurs.map((utilisateur) => (
                <tr key={utilisateur.id} className="transition-colors hover:bg-surface-2/50">
                  <Td>
                    <div className="flex items-center gap-3">
                      <Avatar prenom={utilisateur.prenom} nom={utilisateur.nom} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{nomComplet(utilisateur)}</p>
                        <p className="truncate font-mono text-[11px] text-muted">{utilisateur.email}</p>
                      </div>
                    </div>
                  </Td>
                  <Td>
                    <Badge tone={tonRole(utilisateur.role)}>{ROLE_LABELS[utilisateur.role]}</Badge>
                  </Td>
                  <Td className="hidden lg:table-cell">
                    <span className="text-[12.5px] text-muted">{utilisateur.specialite ?? '—'}</span>
                  </Td>
                  <Td className="hidden md:table-cell">
                    <span className="font-mono text-[12px] text-muted">{utilisateur.telephone ?? '—'}</span>
                  </Td>
                  <Td className="hidden xl:table-cell">
                    <span className="font-mono text-[11.5px] text-muted">
                      {utilisateur.dernierAccesLe ? formatDateHeure(utilisateur.dernierAccesLe) : 'Jamais'}
                    </span>
                  </Td>
                  <Td>
                    <Badge tone={utilisateur.actif ? 'ok' : 'danger'}>
                      {utilisateur.actif ? 'Actif' : 'Désactivé'}
                    </Badge>
                  </Td>
                  {peutGerer ? (
                    <Td className="text-right whitespace-nowrap">
                      <IconButton
                        label={`Modifier ${nomComplet(utilisateur)}`}
                        icon={Pencil}
                        onClick={() => ouvrirEdition(utilisateur)}
                      />
                      <IconButton
                        label={`Réinitialiser le mot de passe de ${nomComplet(utilisateur)}`}
                        icon={KeyRound}
                        onClick={() => {
                          setErreurReinit(null);
                          setAReinitialiser(utilisateur);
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
        ouvert={formOuvert}
        onFermer={() => setFormOuvert(false)}
        titre={enEdition ? `Modifier ${nomComplet(enEdition)}` : 'Nouvel utilisateur'}
        description={
          enEdition
            ? 'Mettez à jour l’identité, le rôle ou l’état du compte.'
            : 'Créez un compte : le rôle détermine les permissions dans toute l’application.'
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOuvert(false)}>
              Annuler
            </Button>
            <Button type="submit" form="form-utilisateur" loading={creer.isPending || modifier.isPending}>
              {enEdition ? 'Enregistrer' : 'Créer le compte'}
            </Button>
          </>
        }
      >
        <form id="form-utilisateur" onSubmit={soumettre} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Prénom" value={prenom} onChange={(e) => setPrenom(e.target.value)} error={erreurs.prenom} maxLength={80} autoFocus />
            <Input label="Nom" value={nom} onChange={(e) => setNom(e.target.value)} error={erreurs.nom} maxLength={80} />
          </div>
          <Input
            label="Adresse e-mail"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={erreurs.email}
            placeholder="prenom.nom@ecole.ci"
            maxLength={160}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Rôle" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {ROLES_ATTRIBUABLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </Select>
            <Input
              label="Spécialité (facultatif)"
              value={specialite}
              onChange={(e) => setSpecialite(e.target.value)}
              placeholder="Mathématiques"
              maxLength={80}
            />
          </div>
          <Input
            label="Téléphone (facultatif)"
            value={telephone}
            onChange={(e) => setTelephone(e.target.value)}
            placeholder="+225 07 00 00 00 00"
            maxLength={30}
          />
          {!enEdition ? (
            <Input
              label="Mot de passe (facultatif)"
              type="text"
              value={motDePasse}
              onChange={(e) => setMotDePasse(e.target.value)}
              placeholder="Laisser vide pour générer un mot de passe"
              hint="8 caractères minimum. Si vous laissez vide, un mot de passe temporaire est généré et affiché une seule fois."
              error={erreurs.motDePasse}
              maxLength={200}
              autoComplete="new-password"
            />
          ) : (
            <label className="flex items-center gap-2.5 rounded-md border border-line bg-paper px-3 py-2.5 text-[13px] text-ink-2">
              <input
                type="checkbox"
                checked={actif}
                onChange={(e) => setActif(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Compte actif (décocher pour désactiver l’accès et fermer les sessions en cours)
            </label>
          )}
          {erreurGlobale ? <Alert>{erreurGlobale}</Alert> : null}
        </form>
      </Modal>

      <Modal
        ouvert={aReinitialiser !== null}
        onFermer={() => setAReinitialiser(null)}
        titre={`Réinitialiser le mot de passe de ${aReinitialiser ? nomComplet(aReinitialiser) : ''} ?`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAReinitialiser(null)}>
              Annuler
            </Button>
            <Button icon={KeyRound} loading={reinitialiser.isPending} onClick={() => void confirmerReinitialisation()}>
              Générer un nouveau mot de passe
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-ink-2">
          Un mot de passe temporaire de 12 caractères sera généré et affiché une seule fois. Toutes les
          sessions ouvertes de ce compte seront fermées.
        </p>
        {erreurReinit ? (
          <div className="mt-3">
            <Alert>{erreurReinit}</Alert>
          </div>
        ) : null}
      </Modal>

      <Modal
        ouvert={motDePasseAffiche !== null}
        onFermer={() => setMotDePasseAffiche(null)}
        titre="Mot de passe temporaire"
        description="Communiquez-le à l’utilisateur par un canal sûr : il ne sera plus jamais affiché."
        footer={
          <>
            <Button variant="secondary" icon={Copy} onClick={() => void copierMotDePasse()}>
              {copie ? 'Copié ✓' : 'Copier'}
            </Button>
            <Button onClick={() => setMotDePasseAffiche(null)}>Terminé</Button>
          </>
        }
      >
        {motDePasseAffiche ? (
          <div className="space-y-3">
            <p className="text-[13px] text-muted">
              Compte : <span className="font-mono text-ink-2">{motDePasseAffiche.email}</span>
            </p>
            <p className="rounded-md border border-line bg-paper px-4 py-3 text-center font-mono text-[20px] tracking-[0.08em] text-ink select-all">
              {motDePasseAffiche.motDePasse}
            </p>
            <p className="text-[12px] leading-snug text-muted">
              Notez-le maintenant : pour le récupérer, il faudra relancer une réinitialisation.
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
