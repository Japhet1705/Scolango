import { useState } from 'react';
import { CreditCard, Printer } from 'lucide-react';
import { useClasses, useEleves, useEtablissement } from '@/lib/queries';
import { CarteEleve } from '@/components/CarteEleve';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Select,
  Skeleton,
} from '@/components/ui';

export function CartesPage() {
  const { data: classesData, isLoading: chargeClasses, isError: erreurClasses, refetch: rechargerClasses } = useClasses();
  const { data: etab } = useEtablissement();
  const [classeChoisie, setClasseChoisie] = useState('');

  const classes = classesData?.data ?? [];
  const classeId = classeChoisie || classes[0]?.id || '';
  const { data: elevesPage, isLoading: chargeEleves, isError: erreurEleves, refetch: rechargerEleves } = useEleves({
    page: 1,
    pageSize: 100,
    classeId: classeId || undefined,
  });

  const eleves = classeId ? (elevesPage?.data ?? []) : [];
  const ecole = etab?.ecole;
  const anneeLibelle = etab?.anneeActive?.libelle ?? '';
  const classeCourante = classes.find((c) => c.id === classeId) ?? null;

  return (
    <div>
      <PageHeader
        eyebrow="Scolarité"
        title="Cartes scolaires"
        description={
          classes.length > 0
            ? 'Choisissez une classe puis imprimez toutes ses cartes (2 par ligne A4, couleurs conservées).'
            : 'Cartes scolaires prêtes à imprimer, classe par classe.'
        }
        actions={
          classes.length > 0 ? (
            <>
              <div className="w-48">
                <Select
                  aria-label="Classe à imprimer"
                  value={classeId}
                  onChange={(e) => setClasseChoisie(e.target.value)}
                  className="h-9"
                >
                  {classes.map((classe) => (
                    <option key={classe.id} value={classe.id}>
                      {classe.nom} ({classe.effectif})
                    </option>
                  ))}
                </Select>
              </div>
              <Button icon={Printer} disabled={eleves.length === 0} onClick={() => window.print()}>
                Imprimer {eleves.length > 0 ? `${eleves.length} carte${eleves.length > 1 ? 's' : ''}` : ''}
              </Button>
            </>
          ) : undefined
        }
      />

      {chargeClasses ? (
        <Card>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[214px] w-[340px] max-w-full" />
            ))}
          </div>
        </Card>
      ) : erreurClasses || !classesData ? (
        <Card>
          <ErrorState onRetry={() => void rechargerClasses()} />
        </Card>
      ) : classes.length === 0 ? (
        <Card>
          <EmptyState
            icon={CreditCard}
            title="Aucune classe"
            description="Les cartes scolaires sont générées à partir des élèves inscrits dans les classes de l’année active."
          />
        </Card>
      ) : chargeEleves ? (
        <Card>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[214px] w-[340px] max-w-full" />
            ))}
          </div>
        </Card>
      ) : erreurEleves ? (
        <Card>
          <ErrorState onRetry={() => void rechargerEleves()} />
        </Card>
      ) : eleves.length === 0 ? (
        <Card>
          <EmptyState
            icon={CreditCard}
            title={`Aucun élève inscrit en ${classeCourante?.nom ?? 'classe'}`}
            description="Inscrivez des élèves dans cette classe pour générer leurs cartes."
          />
        </Card>
      ) : (
        <>
          <p className="no-print mb-4 text-[12.5px] text-muted">
            {eleves.length} élève{eleves.length > 1 ? 's' : ''} en {classeCourante?.nom ?? 'classe'} ·{' '}
            {anneeLibelle || 'année active'} — aperçu ci-dessous, identique à l’impression.
          </p>
          <div className="cartes-grille grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {eleves.map((eleve) => (
              <CarteEleve
                key={eleve.id}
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
                  classe: eleve.classe ? { nom: eleve.classe.nom } : null,
                  tuteurTelephone: eleve.tuteur?.telephone ?? null,
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
