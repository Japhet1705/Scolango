import { Link } from '@tanstack/react-router';
import { ArrowLeft, Printer } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useEleve, useEtablissement } from '@/lib/queries';
import { nomComplet } from '@/lib/format';
import { CarteEleve } from '@/components/CarteEleve';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  classesBouton,
} from '@/components/ui';

export function CarteScolairePage({ id }: { id: string }) {
  const { data, isLoading, isError, error, refetch } = useEleve(id);
  const { data: etab } = useEtablissement();

  const retour = (
    <Link
      to="/eleves/$eleveId"
      params={{ eleveId: id }}
      className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-ink"
    >
      <ArrowLeft size={14} aria-hidden="true" /> Fiche élève
    </Link>
  );

  if (isLoading) {
    return (
      <div>
        {retour}
        <Skeleton className="mb-4 h-[120px]" />
        <Skeleton className="h-[280px]" />
      </div>
    );
  }

  if (isError || !data) {
    if (error instanceof ApiError && error.status === 404) {
      return (
        <div>
          {retour}
          <Card>
            <EmptyState title="Élève introuvable" description="Ce dossier n’existe pas ou n’appartient pas à cet établissement." />
          </Card>
        </div>
      );
    }
    return (
      <div>
        {retour}
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  }

  const { eleve, inscriptions, tuteurs } = data;
  const inscription =
    inscriptions.find((i) => i.anneeScolaire.active) ?? inscriptions[0] ?? null;
  const anneeLibelle = inscription?.anneeScolaire.libelle ?? etab?.anneeActive?.libelle ?? '';
  const ecole = etab?.ecole;

  return (
    <div>
      {retour}
      <PageHeader
        eyebrow="Scolarité"
        title={`Carte scolaire — ${nomComplet(eleve)}`}
        description={`${eleve.matricule} · ${inscription?.classe.nom ?? 'sans classe'} · ${anneeLibelle || 'année active'}`}
        actions={
          <>
            <Button icon={Printer} onClick={() => window.print()}>
              Imprimer la carte
            </Button>
            <Link to="/cartes" className={classesBouton('secondary', 'md')}>
              Cartes d’une classe
            </Link>
            <Link to="/eleves/$eleveId" params={{ eleveId: id }} className={classesBouton('secondary', 'md')}>
              Retour à la fiche
            </Link>
          </>
        }
      />

      <Card>
        <div className="flex flex-col items-center gap-3 py-3">
          <CarteEleve
            ecoleNom={ecole?.nom ?? 'Établissement'}
            ecoleVille={ecole?.ville ?? null}
            anneeLibelle={anneeLibelle || '—'}
            dateCartes={ecole?.dateCartes ?? null}
            eleve={{
              matricule: eleve.matricule,
              nom: eleve.nom,
              prenom: eleve.prenom,
              sexe: eleve.sexe,
              dateNaissance: eleve.dateNaissance,
              classe: inscription ? { nom: inscription.classe.nom } : null,
              tuteurTelephone: tuteurs[0]?.tuteur.telephone ?? null,
            }}
          />
          <p className="no-print max-w-md text-center text-[12px] leading-snug text-muted">
            La carte est imprimée telle quelle (340 × 214 px). Le bouton « Imprimer » masque le menu et
            les actions pour ne garder que la carte sur la feuille.
          </p>
        </div>
      </Card>
    </div>
  );
}
