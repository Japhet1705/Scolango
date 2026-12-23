import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Eye, EyeOff, GraduationCap, Loader2 } from 'lucide-react';
import { ROLE_LABELS } from '@scolango/domain';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { DemoAccounts } from '@/lib/types';
import { Alert, Button, Input } from '@/components/ui';

const POINTS_FORTS = [
  { titre: 'Base de données', texte: 'PostgreSQL 16, un seul schéma, migrations versionnées.' },
  { titre: 'Accès', texte: '10 rôles, permissions granulaires partagées API et interface.' },
  { titre: 'Sessions', texte: 'Jeton court en mémoire, cookie httpOnly, rotation à chaque renouvellement.' },
];

export function LoginPage() {
  const { connexion } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [voirMotDePasse, setVoirMotDePasse] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [profilEnCours, setProfilEnCours] = useState<string | null>(null);

  const { data: demo } = useQuery({
    queryKey: ['demo-accounts'],
    queryFn: () => apiFetch<DemoAccounts>('/auth/demo-accounts', { auth: false, retry: false }),
    retry: false,
    staleTime: Infinity,
  });

  function messageErreur(err: unknown): string {
    if (err instanceof ApiError) return err.message;
    return 'Connexion impossible. Vérifiez votre réseau et réessayez.';
  }

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    setErreur(null);
    setEnvoi(true);
    try {
      await connexion(email.trim(), password);
    } catch (err) {
      setErreur(messageErreur(err));
    } finally {
      setEnvoi(false);
    }
  }

  async function connexionDemo(compteEmail: string, motDePasse: string) {
    setErreur(null);
    setProfilEnCours(compteEmail);
    setEmail(compteEmail);
    setPassword(motDePasse);
    try {
      await connexion(compteEmail, motDePasse);
    } catch (err) {
      setErreur(messageErreur(err));
    } finally {
      setProfilEnCours(null);
    }
  }

  return (
    <div className="flex min-h-screen bg-paper">
      {/* Panneau éditorial — desktop */}
      <aside className="relative hidden w-[46%] flex-col justify-between bg-[#0b3a2e] px-10 py-10 text-[#f3f0e6] lg:flex xl:px-14">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-md border border-white/15 bg-white/10 text-[#f3f0e6]">
            <GraduationCap size={18} aria-hidden="true" />
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.01em]">Scolango</span>
          <span className="rounded border border-white/15 px-1.5 py-px font-mono text-[9.5px] tracking-wide text-[#a9cfc0]">
            v2
          </span>
        </div>

        <div className="max-w-[480px]">
          <p className="font-mono text-[10.5px] tracking-[0.18em] text-[#93c1af] uppercase">ERP scolaire</p>
          <p className="mt-4 text-[33px] leading-[1.08] font-semibold tracking-[-0.025em] text-[#f8f5ec] xl:text-[41px]">
            Toute la vie de l’établissement, dans une seule source de vérité.
          </p>
          <p className="mt-4 max-w-[44ch] text-[14px] leading-relaxed text-[#c6d9d1]">
            Élèves, classes, notes, présences et paiements — servis par une API unique, pensés pour
            plusieurs postes et pour l’impression.
          </p>
        </div>

        <ul className="border-t border-white/15">
          {POINTS_FORTS.map((point) => (
            <li key={point.titre} className="flex gap-4 border-b border-white/10 py-3">
              <span className="w-28 shrink-0 pt-0.5 font-mono text-[9.5px] tracking-[0.12em] text-[#8fbfae] uppercase">
                {point.titre}
              </span>
              <span className="text-[13px] leading-snug text-[#e3ece7]">{point.texte}</span>
            </li>
          ))}
        </ul>
      </aside>

      {/* Formulaire */}
      <main className="flex flex-1 items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-[380px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-accent text-accent-fg">
              <GraduationCap size={18} aria-hidden="true" />
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Scolango</span>
          </div>

          <h1 className="text-[25px] leading-tight font-semibold tracking-[-0.02em] text-ink">Connexion</h1>
          <p className="mt-1 text-[13.5px] text-muted">Accédez à l’espace de votre établissement.</p>

          <form onSubmit={soumettre} className="mt-6 space-y-4" noValidate>
            {erreur ? <Alert>{erreur}</Alert> : null}

            <Input
              label="Adresse e-mail"
              type="email"
              name="email"
              autoComplete="username"
              placeholder="prenom.nom@le-phare.ci"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <div className="relative">
              <Input
                label="Mot de passe"
                type={voirMotDePasse ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                placeholder="Votre mot de passe"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pr-10"
                required
              />
              <button
                type="button"
                onClick={() => setVoirMotDePasse((v) => !v)}
                aria-label={voirMotDePasse ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                className="absolute right-2.5 bottom-[9px] rounded p-1 text-muted hover:text-ink"
              >
                {voirMotDePasse ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </div>

            <Button type="submit" loading={envoi} className="w-full" icon={ArrowRight}>
              Se connecter
            </Button>
          </form>

          {demo ? (
            <section className="mt-8 rounded-lg border border-line bg-surface p-4" aria-label="Comptes de démonstration">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[10px] tracking-[0.14em] text-muted uppercase">Mode démonstration</p>
                <span className="rounded bg-amber-soft px-1.5 py-0.5 font-mono text-[9.5px] tracking-wide text-amber uppercase">
                  dev
                </span>
              </div>
              <p className="mt-1.5 text-[12.5px] text-muted">
                Comptes du seed. Mot de passe :{' '}
                <code className="font-mono text-[12px] text-ink-2">{demo.password}</code>
              </p>
              <div className="mt-3 grid gap-0.5">
                {demo.accounts.map((compte) => (
                  <button
                    key={compte.email}
                    type="button"
                    disabled={envoi || profilEnCours !== null}
                    onClick={() => void connexionDemo(compte.email, demo.password)}
                    className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-surface-2 disabled:opacity-60"
                  >
                    <span className="min-w-0">
                      <span className="block text-[12.5px] font-medium text-ink-2">
                        {ROLE_LABELS[compte.role]}
                      </span>
                      <span className="block truncate font-mono text-[10.5px] text-muted">{compte.email}</span>
                    </span>
                    {profilEnCours === compte.email ? (
                      <Loader2 size={14} className="animate-spin text-muted" aria-hidden="true" />
                    ) : (
                      <ArrowRight size={14} className="shrink-0 text-muted" aria-hidden="true" />
                    )}
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <p className="mt-8 text-center font-mono text-[10.5px] tracking-wide text-muted">
            Scolango v2.0 · connexion sécurisée
          </p>
        </div>
      </main>
    </div>
  );
}
