import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import {
  GraduationCap,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { can, ROLE_LABELS, type Permission } from '@scolango/domain';
import { useAuth } from '@/lib/auth';
import { NAVIGATION, type ItemNavigation, type RouteApp } from '@/lib/navigation';
import { appliquerTheme, themeInitial, type Theme } from '@/lib/theme';
import { Avatar, IconButton, cx } from '@/components/ui';
import { CommandPalette } from '@/components/CommandPalette';
import { Toaster } from '@/components/Toaster';

function estActif(pathname: string, item: ItemNavigation): boolean {
  if (item.exact) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => themeInitial());
  const basculer = () => {
    const suivant: Theme = theme === 'dark' ? 'light' : 'dark';
    appliquerTheme(suivant);
    setTheme(suivant);
  };
  const Icone: LucideIcon = theme === 'dark' ? Sun : Moon;
  return (
    <IconButton
      label={theme === 'dark' ? 'Passer en thème clair' : 'Passer en thème sombre'}
      icon={Icone}
      onClick={basculer}
    />
  );
}

function SidebarContenu({ onNavigate }: { onNavigate?: () => void }) {
  const { auth, deconnexion } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (auth.status !== 'auth') return null;

  const { user } = auth;
  const peut = (permission?: Permission) => (permission ? can(user.role, permission) : true);
  const aTableauDeBord = peut('dashboard.lire');

  const groupes = NAVIGATION.map((groupe) => ({
    ...groupe,
    items: groupe.items.filter((item) => peut(item.permission)),
  })).filter((groupe) => groupe.items.length > 0);

  return (
    <>
      <div className="flex items-center gap-2.5 px-2 pt-1 pb-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-md bg-accent text-accent-fg">
          <GraduationCap size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="flex items-baseline gap-1.5 text-[15px] leading-none font-semibold tracking-[-0.01em] text-ink">
            Scolango
            <span className="font-mono text-[9.5px] font-medium tracking-wide text-muted">v2</span>
          </p>
          <p className="mt-1 truncate text-[11.5px] text-muted">{user.ecole?.nom ?? 'Établissement'}</p>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto pb-4" aria-label="Navigation principale">
        {!aTableauDeBord ? (
          <div className="pb-2">
            <p className="px-2.5 pt-3 pb-1.5 font-mono text-[10px] tracking-[0.14em] text-muted uppercase">
              Espace personnel
            </p>
            <Link
              to="/"
              onClick={onNavigate}
              className={cx(
                'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13.5px] font-medium transition-colors',
                pathname === '/'
                  ? 'bg-accent-soft text-accent'
                  : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
              )}
            >
              <UserRound size={16} aria-hidden="true" />
              Mon espace
            </Link>
          </div>
        ) : null}

        {groupes.map((groupe) => (
          <div key={groupe.titre}>
            <p className="px-2.5 pt-4 pb-1.5 font-mono text-[10px] tracking-[0.14em] text-muted uppercase">
              {groupe.titre}
            </p>
            {groupe.items.map((item) => {
              const Icone = item.icon;
              const actif = estActif(pathname, item);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={onNavigate}
                  aria-current={actif ? 'page' : undefined}
                  className={cx(
                    'group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13.5px] font-medium transition-colors',
                    actif ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
                  )}
                >
                  <Icone
                    size={16}
                    aria-hidden="true"
                    className={actif ? 'text-accent' : 'text-muted group-hover:text-ink-2'}
                  />
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.phase ? (
                    <span className="rounded border border-line px-1 py-px font-mono text-[9.5px] tracking-wide text-muted uppercase">
                      {item.phase}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-line px-1 pt-3">
        <div className="flex items-center gap-2.5 px-1.5 py-1">
          <Avatar prenom={user.prenom} nom={user.nom} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12.5px] leading-tight font-medium text-ink">
              {user.prenom} {user.nom}
            </p>
            <p className="truncate text-[11px] text-muted">{ROLE_LABELS[user.role]}</p>
          </div>
          <IconButton label="Se déconnecter" icon={LogOut} onClick={() => void deconnexion()} />
        </div>
        <p className="px-1.5 pt-2 pb-1 font-mono text-[10px] text-muted/80">Scolango v2.0</p>
      </div>
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { auth } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [drawer, setDrawer] = useState(false);
  const [paletteOuverte, setPaletteOuverte] = useState(false);

  useEffect(() => {
    setDrawer(false);
  }, [pathname]);

  // Raccourcis clavier (L5.4) : Ctrl+K / Cmd+K ouvre la palette, « g » puis une
  // lettre mène directement à un écran (g e = élèves, g f = finance, g t = accueil…).
  useEffect(() => {
    if (auth.status !== 'auth') return undefined;
    const role = auth.user.role;
    let dernierG = 0;
    const cibles: Record<string, RouteApp> = {
      t: '/', e: '/eleves', c: '/classes', m: '/matieres', k: '/cartes', n: '/notes',
      p: '/presences', f: '/finance', s: '/pilotage', b: '/etablissement', u: '/utilisateurs', j: '/journal',
    };
    const enChamp = (cible: EventTarget | null): boolean =>
      cible instanceof HTMLElement &&
      (cible.tagName === 'INPUT' || cible.tagName === 'TEXTAREA' || cible.tagName === 'SELECT' || cible.isContentEditable);
    const surTouche = (evenement: KeyboardEvent) => {
      if (evenement.key === 'Escape') {
        setPaletteOuverte(false);
        return;
      }
      if ((evenement.ctrlKey || evenement.metaKey) && evenement.key.toLowerCase() === 'k') {
        evenement.preventDefault();
        setPaletteOuverte((ouverte) => !ouverte);
        return;
      }
      if (evenement.ctrlKey || evenement.metaKey || evenement.altKey || enChamp(evenement.target)) return;
      const touche = evenement.key.toLowerCase();
      if (touche === 'g') {
        dernierG = Date.now();
        return;
      }
      if (dernierG === 0 || Date.now() - dernierG > 1400) return;
      dernierG = 0;
      const cible = cibles[touche];
      if (!cible) return;
      const permission =
        cible === '/'
          ? 'dashboard.lire'
          : NAVIGATION.flatMap((groupe) => groupe.items).find((item) => item.to === cible)?.permission;
      if (permission && !can(role, permission)) return;
      evenement.preventDefault();
      void navigate({ to: cible } as never);
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [auth, navigate]);

  if (auth.status !== 'auth') return null;
  const { user } = auth;

  return (
    <div className="min-h-screen bg-paper">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line bg-surface px-3 pt-4 lg:flex">
        <SidebarContenu />
      </aside>

      {drawer ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Fermer le menu"
            className="absolute inset-0 bg-black/45"
            onClick={() => setDrawer(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-[276px] flex-col border-r border-line bg-surface px-3 pt-4 shadow-xl">
            <div className="absolute top-3 right-3">
              <IconButton label="Fermer le menu" icon={X} onClick={() => setDrawer(false)} />
            </div>
            <SidebarContenu onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      ) : null}

      <div className="app-main flex min-h-screen flex-col lg:pl-[248px]">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-paper/95 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setDrawer(true)}
            aria-label="Ouvrir le menu"
            className="-ml-1 inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 lg:hidden"
          >
            <Menu size={19} aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12.5px] text-muted">
              <span className="font-medium text-ink-2">{user.ecole?.nom ?? 'Scolango'}</span>
              <span className="mx-2 text-line-strong">/</span>
              <span>{ROLE_LABELS[user.role]}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPaletteOuverte(true)}
            aria-label="Ouvrir la palette de commandes (Ctrl+K)"
            className="hidden items-center gap-2 rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12.5px] text-muted transition-colors hover:border-line-strong hover:text-ink-2 sm:inline-flex"
          >
            <Search size={14} aria-hidden="true" />
            Rechercher…
            <kbd className="ml-2 rounded border border-line bg-paper px-1.5 py-0.5 font-mono text-[10px] text-muted">Ctrl K</kbd>
          </button>
          <IconButton label="Rechercher" icon={Search} onClick={() => setPaletteOuverte(true)} className="sm:hidden" />
          <ThemeToggle />
          <span className="hidden h-6 w-px bg-line sm:block" aria-hidden="true" />
          <div className="hidden items-center gap-2 sm:flex">
            <Avatar prenom={user.prenom} nom={user.nom} size="sm" />
            <div className="leading-tight">
              <p className="text-[12.5px] font-medium text-ink">
                {user.prenom} {user.nom}
              </p>
              <p className="text-[11px] text-muted">{ROLE_LABELS[user.role]}</p>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</main>

        <footer className="no-print px-4 pb-6 text-center font-mono text-[10.5px] tracking-wide text-muted/80 sm:px-6">
          Scolango v2.0 · données servies par l’API · Ctrl K pour rechercher
        </footer>
      </div>

      <CommandPalette ouverte={paletteOuverte} onFermer={() => setPaletteOuverte(false)} />
      <Toaster />
    </div>
  );
}
