import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  useNavigate,
} from '@tanstack/react-router';
import { GraduationCap, Loader2 } from 'lucide-react';
import { can } from '@scolango/domain';
import { useAuth } from './lib/auth';
import { AppShell } from './components/AppShell';
import { Guard } from './components/Guard';
import { LoginPage } from './pages/LoginPage';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const ElevesPage = lazy(() => import('./pages/ElevesPage').then((m) => ({ default: m.ElevesPage })));
const EleveDetailPage = lazy(() =>
  import('./pages/EleveDetailPage').then((m) => ({ default: m.EleveDetailPage })),
);
const ClassesPage = lazy(() =>
  import('./pages/ClassesPage').then((m) => ({ default: m.ClassesPage })),
);
const UtilisateursPage = lazy(() =>
  import('./pages/UtilisateursPage').then((m) => ({ default: m.UtilisateursPage })),
);
const JournalPage = lazy(() => import('./pages/JournalPage').then((m) => ({ default: m.JournalPage })));
const EtablissementPage = lazy(() =>
  import('./pages/EtablissementPage').then((m) => ({ default: m.EtablissementPage })),
);
const EcolesPage = lazy(() => import('./pages/EcolesPage').then((m) => ({ default: m.EcolesPage })));
const NouvelleClassePage = lazy(() =>
  import('./pages/NouvelleClassePage').then((m) => ({ default: m.NouvelleClassePage })),
);
const NouvelElevePage = lazy(() =>
  import('./pages/NouvelElevePage').then((m) => ({ default: m.NouvelElevePage })),
);
const ModifierClassePage = lazy(() =>
  import('./pages/ModifierClassePage').then((m) => ({ default: m.ModifierClassePage })),
);
const ModifierElevePage = lazy(() =>
  import('./pages/ModifierElevePage').then((m) => ({ default: m.ModifierElevePage })),
);
const MatieresPage = lazy(() =>
  import('./pages/MatieresPage').then((m) => ({ default: m.MatieresPage })),
);
const ImporterElevesPage = lazy(() =>
  import('./pages/ImporterElevesPage').then((m) => ({ default: m.ImporterElevesPage })),
);
const CarteScolairePage = lazy(() =>
  import('./pages/CarteScolairePage').then((m) => ({ default: m.CarteScolairePage })),
);
const CartesPage = lazy(() => import('./pages/CartesPage').then((m) => ({ default: m.CartesPage })));
const NotesPage = lazy(() => import('./pages/NotesPage').then((m) => ({ default: m.NotesPage })));
const PresencesPage = lazy(() =>
  import('./pages/PresencesPage').then((m) => ({ default: m.PresencesPage })),
);
const EmploiDuTempsPage = lazy(() =>
  import('./pages/EmploiDuTempsPage').then((m) => ({ default: m.EmploiDuTempsPage })),
);
const MonEspacePage = lazy(() =>
  import('./pages/MonEspacePage').then((m) => ({ default: m.MonEspacePage })),
);
const FinancePage = lazy(() =>
  import('./pages/FinancePage').then((m) => ({ default: m.FinancePage })),
);
const PilotagePage = lazy(() =>
  import('./pages/PilotagePage').then((m) => ({ default: m.PilotagePage })),
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
);

function ChargementPage() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-20 text-muted" role="status">
      <Loader2 size={18} className="animate-spin" aria-hidden="true" />
      <p className="font-mono text-[10.5px] tracking-[0.14em] uppercase">Chargement…</p>
    </div>
  );
}

function SuspensePage({ children }: { children: ReactNode }) {
  return <Suspense fallback={<ChargementPage />}>{children}</Suspense>;
}

function EcranDemarrage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-paper">
      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-accent-fg">
        <GraduationCap size={20} aria-hidden="true" />
      </span>
      <p className="font-mono text-[10.5px] tracking-[0.14em] text-muted uppercase">
        Chargement de la session…
      </p>
    </div>
  );
}

function RootLayout() {
  const { auth } = useAuth();
  if (auth.status === 'chargement') return <EcranDemarrage />;
  if (auth.status === 'anonyme') return <LoginPage />;
  return (
    <AppShell>
      <SuspensePage>
        <Outlet />
      </SuspensePage>
    </AppShell>
  );
}

function HomeRoute() {
  const { auth } = useAuth();
  if (auth.status !== 'auth') return null;
  if (!can(auth.user.role, 'dashboard.lire')) return <MonEspacePage />;
  return <DashboardPage />;
}

function LoginRoute() {
  const { auth } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (auth.status === 'auth') void navigate({ to: '/', replace: true });
  }, [auth.status, navigate]);
  return null;
}

const rootRoute = createRootRoute({
  component: RootLayout,
  notFoundComponent: () => (
    <SuspensePage>
      <NotFoundPage />
    </SuspensePage>
  ),
});

const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: HomeRoute });
const loginRoute = createRoute({ getParentRoute: () => rootRoute, path: '/login', component: LoginRoute });

const elevesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/eleves',
  component: () => (
    <Guard permission="eleves.lire">
      <ElevesPage />
    </Guard>
  ),
});

const eleveDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/eleves/$eleveId',
  component: function EleveDetailRoute() {
    const { eleveId } = eleveDetailRoute.useParams();
    return (
      <Guard permission="eleves.lire">
        <EleveDetailPage id={eleveId} />
      </Guard>
    );
  },
});

const nouvelEleveRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/eleves/nouveau',
  component: () => (
    <Guard permission="eleves.ecrire">
      <NouvelElevePage />
    </Guard>
  ),
});

const elevesImportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/eleves/import',
  component: () => (
    <Guard permission="eleves.ecrire">
      <ImporterElevesPage />
    </Guard>
  ),
});

const eleveModifierRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/eleves/$eleveId/modifier',
  component: function EleveModifierRoute() {
    const { eleveId } = eleveModifierRoute.useParams();
    return (
      <Guard permission="eleves.ecrire">
        <ModifierElevePage id={eleveId} />
      </Guard>
    );
  },
});

const eleveCarteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/eleves/$eleveId/carte',
  component: function EleveCarteRoute() {
    const { eleveId } = eleveCarteRoute.useParams();
    return (
      <Guard permission="eleves.lire">
        <CarteScolairePage id={eleveId} />
      </Guard>
    );
  },
});

const classesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/classes',
  component: () => (
    <Guard permission="classes.lire">
      <ClassesPage />
    </Guard>
  ),
});

const nouvelleClasseRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/classes/nouvelle',
  component: () => (
    <Guard permission="classes.ecrire">
      <NouvelleClassePage />
    </Guard>
  ),
});

const modifierClasseRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/classes/$classeId/modifier',
  component: function ModifierClasseRoute() {
    const { classeId } = modifierClasseRoute.useParams();
    return (
      <Guard permission="classes.ecrire">
        <ModifierClassePage id={classeId} />
      </Guard>
    );
  },
});

const matieresRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/matieres',
  component: () => (
    <Guard permission="matieres.lire">
      <MatieresPage />
    </Guard>
  ),
});

const cartesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/cartes',
  component: () => (
    <Guard permission="eleves.lire">
      <CartesPage />
    </Guard>
  ),
});

const notesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/notes',
  component: () => (
    <Guard permission="notes.lire">
      <NotesPage />
    </Guard>
  ),
});

const presencesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/presences',
  component: () => (
    <Guard permission="presences.lire">
      <PresencesPage />
    </Guard>
  ),
});

const emploiDuTempsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/emploi-du-temps',
  component: () => (
    <Guard permission="emploi_du_temps.lire">
      <EmploiDuTempsPage />
    </Guard>
  ),
});

const financeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/finance',
  component: () => (
    <Guard permission="finance.lire">
      <FinancePage />
    </Guard>
  ),
});

const etablissementRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/etablissement',
  component: () => (
    <Guard permission="etablissement.lire">
      <EtablissementPage />
    </Guard>
  ),
});

const ecolesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/ecoles',
  component: () => (
    <Guard permission="ecoles.gerer">
      <EcolesPage />
    </Guard>
  ),
});

const pilotageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/pilotage',
  component: () => (
    <Guard permission="statistiques.lire">
      <PilotagePage />
    </Guard>
  ),
});

const utilisateursRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/utilisateurs',
  component: () => (
    <Guard permission="utilisateurs.lire">
      <UtilisateursPage />
    </Guard>
  ),
});

const journalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/journal',
  component: () => (
    <Guard permission="audit.lire">
      <JournalPage />
    </Guard>
  ),
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  elevesRoute,
  elevesImportRoute,
  nouvelEleveRoute,
  eleveModifierRoute,
  eleveCarteRoute,
  eleveDetailRoute,
  classesRoute,
  nouvelleClasseRoute,
  modifierClasseRoute,
  matieresRoute,
  cartesRoute,
  notesRoute,
  presencesRoute,
  emploiDuTempsRoute,
  financeRoute,
  pilotageRoute,
  etablissementRoute,
  ecolesRoute,
  utilisateursRoute,
  journalRoute,
]);

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
