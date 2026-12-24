import { useEffect, useState, type ReactNode } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import {
  GraduationCap,
  LogOut,
  Menu,
  Moon,
  Sun,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { can, ROLE_LABELS, type Permission } from '@scolango/domain';
import { useAuth } from '@/lib/auth';
import { NAVIGATION, type ItemNavigation } from '@/lib/navigation';
import { appliquerTheme, themeInitial, type Theme } from '@/lib/theme';
import { Avatar, IconButton, cx } from '@/components/ui';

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
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    setDrawer(false);
  }, [pathname]);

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
          Scolango v2.0 · données servies par l’API
        </footer>
      </div>
    </div>
  );
}
