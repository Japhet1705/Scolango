import { Link } from '@tanstack/react-router';
import { Compass } from 'lucide-react';
import { Card, EmptyState } from '@/components/ui';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg py-10">
      <Card>
        <EmptyState
          icon={Compass}
          title="Page introuvable"
          description="L’adresse demandée n’existe pas dans Scolango."
          action={
            <Link to="/" className="text-[13px] font-medium text-accent hover:underline">
              Retour à l’accueil
            </Link>
          }
        />
      </Card>
    </div>
  );
}
