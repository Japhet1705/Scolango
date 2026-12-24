import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/ui';
import { MesBulletinsPanel } from '@/components/evaluation/MesBulletinsPanel';

/** Accueil des comptes parent / élève : consultation de leurs bulletins. */
export function MonEspacePage() {
  const { auth } = useAuth();
  const prenom = auth.status === 'auth' ? auth.user.prenom : '';
  return (
    <div>
      <PageHeader
        eyebrow="Espace personnel"
        title={`Bonjour ${prenom}`}
        description="Retrouvez ici les bulletins scolaires de l’année en cours et téléchargez-les en PDF. Les absences et la scolarité arrivent dans une prochaine étape."
      />
      <MesBulletinsPanel />
    </div>
  );
}
