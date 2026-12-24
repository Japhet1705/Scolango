import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/ui';
import { MesBulletinsPanel } from '@/components/evaluation/MesBulletinsPanel';
import { MesPresencesPanel } from '@/components/vie-scolaire/MesPresencesPanel';

/** Accueil des comptes parent / élève : bulletins et assiduité. */
export function MonEspacePage() {
  const { auth } = useAuth();
  const prenom = auth.status === 'auth' ? auth.user.prenom : '';
  return (
    <div className="space-y-8">
      <section aria-label="Bulletins scolaires">
        <PageHeader
          eyebrow="Espace personnel"
          title={`Bonjour ${prenom}`}
          description="Retrouvez ici les bulletins scolaires et le suivi des absences de l’année en cours. La situation financière arrivera avec la phase Comptabilité."
        />
        <MesBulletinsPanel />
      </section>

      <section aria-label="Assiduité">
        <div className="mb-3">
          <p className="font-mono text-[10.5px] tracking-[0.14em] text-accent uppercase">Vie scolaire</p>
          <h2 className="mt-1 text-[19px] leading-tight font-semibold tracking-[-0.01em] text-ink">
            Assiduité
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            Absences, retards et taux de présence de l’année scolaire en cours.
          </p>
        </div>
        <MesPresencesPanel />
      </section>
    </div>
  );
}
