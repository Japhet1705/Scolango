import {
  BarChart3,
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarRange,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  Layers,
  School,
  ScrollText,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { Permission } from '@scolango/domain';

export type RouteApp =
  | '/'
  | '/login'
  | '/eleves'
  | '/eleves/nouveau'
  | '/eleves/import'
  | '/classes'
  | '/classes/nouvelle'
  | '/matieres'
  | '/cartes'
  | '/notes'
  | '/presences'
  | '/emploi-du-temps'
  | '/finance'
  | '/pilotage'
  | '/etablissement'
  | '/ecoles'
  | '/utilisateurs'
  | '/journal';

export interface ItemNavigation {
  to: RouteApp;
  label: string;
  icon: LucideIcon;
  permission?: Permission;
  /** Phase de livraison pour les écrans encore en attente. */
  phase?: string;
  exact?: boolean;
}

export interface GroupeNavigation {
  titre: string;
  items: ItemNavigation[];
}

export const NAVIGATION: GroupeNavigation[] = [
  {
    titre: 'Pilotage',
    items: [
      { to: '/', label: 'Tableau de bord', icon: LayoutDashboard, permission: 'dashboard.lire', exact: true },
      { to: '/pilotage', label: 'Statistiques', icon: BarChart3, permission: 'statistiques.lire' },
    ],
  },
  {
    titre: 'Scolarité',
    items: [
      { to: '/eleves', label: 'Élèves', icon: Users, permission: 'eleves.lire' },
      { to: '/classes', label: 'Classes', icon: Layers, permission: 'classes.lire' },
      { to: '/matieres', label: 'Matières', icon: BookOpen, permission: 'matieres.lire' },
      { to: '/cartes', label: 'Cartes scolaires', icon: CreditCard, permission: 'eleves.lire' },
    ],
  },
  {
    titre: 'Évaluation',
    items: [{ to: '/notes', label: 'Notes & bulletins', icon: ClipboardList, permission: 'notes.lire' }],
  },
  {
    titre: 'Vie scolaire',
    items: [
      { to: '/presences', label: 'Présences', icon: CalendarCheck, permission: 'presences.lire' },
      { to: '/emploi-du-temps', label: 'Emploi du temps', icon: CalendarRange, permission: 'emploi_du_temps.lire' },
    ],
  },
  {
    titre: 'Finance',
    items: [{ to: '/finance', label: 'Comptabilité', icon: Wallet, permission: 'finance.lire' }],
  },
  {
    titre: 'Administration',
    items: [
      { to: '/ecoles', label: 'Écoles', icon: School, permission: 'ecoles.gerer' },
      { to: '/etablissement', label: 'Établissement', icon: Building2, permission: 'etablissement.lire' },
      { to: '/utilisateurs', label: 'Utilisateurs', icon: UserCog, permission: 'utilisateurs.lire' },
      { to: '/journal', label: 'Journal d’audit', icon: ScrollText, permission: 'audit.lire' },
    ],
  },
];
