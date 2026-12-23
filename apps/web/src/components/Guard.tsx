import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ShieldAlert } from 'lucide-react';
import { can, ROLE_LABELS, type Permission } from '@scolango/domain';
import { useAuth } from '@/lib/auth';

/** N'affiche ses enfants que si le rôle de l'utilisateur porte la permission. */
export function Guard({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { auth } = useAuth();
  if (auth.status !== 'auth') return null;
  if (!can(auth.user.role, permission)) {
    return (
      <div className="mx-auto max-w-md rounded-lg border border-line bg-surface p-8 text-center">
        <ShieldAlert className="mx-auto text-amber" size={28} aria-hidden="true" />
        <h1 className="mt-3 text-lg font-semibold text-ink">Accès non autorisé</h1>
        <p className="mt-1 text-[13.5px] text-muted">
          Votre rôle ({ROLE_LABELS[auth.user.role]}) ne donne pas accès à cette page.
        </p>
        <Link to="/" className="mt-4 inline-block text-[13.5px] font-medium text-accent hover:underline">
          Retour à l’accueil
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}
