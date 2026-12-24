import { ArrowLeft } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useClasse } from '@/lib/queries';
import { FormulaireClasse } from '@/components/FormulaireClasse';
import {
  Card,
  EmptyState,
  ErrorState,
  LienBouton,
  PageHeader,
  Skeleton,
} from '@/components/ui';

export function ModifierClassePage({ id }: { id: string }) {
  const { data, isLoading, isError, error, refetch } = useClasse(id);

  if (isLoading) {
    return (
      <div>
        <PageHeader eyebrow="Scolarité" title="Modifier la classe" actions={<LienBouton to="/classes" variant="secondary" icon={ArrowLeft}>Retour aux classes</LienBouton>} />
        <div className="grid gap-4 lg:grid-cols-12">
          <Skeleton className="h-[420px] lg:col-span-8" />
          <Skeleton className="h-[300px] lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    if (error instanceof ApiError && error.status === 404) {
      return (
        <div>
          <LienBouton to="/classes" variant="ghost" icon={ArrowLeft} className="mb-4">
            Classes
          </LienBouton>
          <Card>
            <EmptyState
              title="Classe introuvable"
              description="Cette classe n’existe pas ou n’appartient pas à cet établissement."
              action={
                <LienBouton to="/classes" variant="secondary">
                  Retour aux classes
                </LienBouton>
              }
            />
          </Card>
        </div>
      );
    }
    return (
      <div>
        <PageHeader eyebrow="Scolarité" title="Modifier la classe" />
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  }

  return <FormulaireClasse classe={data} />;
}
