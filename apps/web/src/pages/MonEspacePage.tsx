import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/ui';
import { MesBulletinsPanel } from '@/components/evaluation/MesBulletinsPanel';
import { MesPresencesPanel } from '@/components/vie-scolaire/MesPresencesPanel';
import { MesFinancesPanel } from '@/components/finance/MesFinancesPanel';

/** Accueil des comptes parent / élève : bulletins, assiduité et situation financière. */
export function MonEspacePage() {
  const { auth } = useAuth();
  const prenom = auth.status === 'auth' ? auth.user.prenom : '';
  const estParent = auth.status === 'auth' && auth.user.role === 'parent';
  return (
    <div className="space-y-8">
      <section aria-label="Bulletins scolaires">
        <PageHeader
          eyebrow="Espace personnel"
          title={`Bonjour ${prenom}`}
          description="Retrouvez ici les bulletins scolaires, le suivi des absences et la situation financière de l’année en cours."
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

      {estParent ? (
        <section aria-label="Situation financière">
          <div className="mb-3">
            <p className="font-mono text-[10.5px] tracking-[0.14em] text-accent uppercase">Scolarité</p>
            <h2 className="mt-1 text-[19px] leading-tight font-semibold tracking-[-0.01em] text-ink">
              Situation financière
            </h2>
            <p className="mt-1 text-[13px] text-muted">
              Frais, échéancier, paiements et reçus de l’année en cours.
            </p>
          </div>
          <MesFinancesPanel />
        </section>
      ) : null}
    </div>
  );
}
