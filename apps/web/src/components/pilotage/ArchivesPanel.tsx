import { useEffect, useState } from 'react';
import { Archive, FileText, Loader2 } from 'lucide-react';
import { ApiError, telechargerFichier } from '@/lib/api';
import { useArchivesAnnee, useStatistiquesPilotage } from '@/lib/queries';
import { formatDate } from '@/lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';

export function ArchivesPanel() {
  const annees = useStatistiquesPilotage(null);
  const [anneeId, setAnneeId] = useState<string | null>(null);
  const archives = useArchivesAnnee(anneeId);
  const [telechargement, setTelechargement] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const anneesCloturees = (annees.data?.annees ?? []).filter((a) => a.clotureeLe !== null);

  // Sélectionne par défaut l'année clôturée la plus récente.
  useEffect(() => {
    if (anneeId === null && anneesCloturees.length > 0) {
      setAnneeId(anneesCloturees[0]!.id);
    }
  }, [anneeId, anneesCloturees]);

  if (annees.isLoading) return <Skeleton className="h-64" />;
  if (annees.isError) {
    return (
      <Card>
        <ErrorState message="Impossible de charger les années scolaires." onRetry={() => void annees.refetch()} />
      </Card>
    );
  }

  if (anneesCloturees.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={Archive}
          title="Aucune année clôturée"
          description="Les années archivées apparaissent ici après la clôture. Les données (notes, présences, paiements, reçus) restent consultables et les bulletins réimprimables."
        />
      </Card>
    );
  }

  const data = archives.data;
  const telechargerBulletins = async (classeId: string, classeNom: string, periodeId: string, periodeNom: string) => {
    const cle = `${classeId}:${periodeId}`;
    setErreur(null);
    setTelechargement(cle);
    try {
      await telechargerFichier(
        `/bulletins/classe/${encodeURIComponent(classeId)}/pdf?periodeId=${encodeURIComponent(periodeId)}`,
        `bulletins-${classeNom}-${periodeNom}.pdf`,
      );
    } catch (error) {
      setErreur(error instanceof ApiError ? error.message : 'Téléchargement des bulletins impossible.');
    } finally {
      setTelechargement(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-full max-w-xs">
          <Select label="Année archivée" value={anneeId ?? ''} onChange={(evenement) => setAnneeId(evenement.target.value)}>
            {anneesCloturees.map((annee) => (
              <option key={annee.id} value={annee.id}>
                {annee.libelle} · clôturée le {formatDate(annee.clotureeLe!)}
              </option>
            ))}
          </Select>
        </div>
        {data ? (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{formatDate(data.annee.dateDebut)} → {formatDate(data.annee.dateFin)}</Badge>
            <Badge tone="neutral">
              {data.classes.length} classe{data.classes.length > 1 ? 's' : ''} · {data.classes.reduce((s, c) => s + c.effectif, 0)} élèves
            </Badge>
            <Badge tone="neutral">{data.periodes.length} période{data.periodes.length > 1 ? 's' : ''}</Badge>
          </div>
        ) : null}
      </div>

      {archives.isLoading || !data ? (
        archives.isError ? (
          <Card>
            <ErrorState message="Impossible de charger les archives de cette année." onRetry={() => void archives.refetch()} />
          </Card>
        ) : (
          <Skeleton className="h-64" />
        )
      ) : (
        <>
          <Alert tone="warn">
            L’année <strong>{data.annee.libelle}</strong> est archivée : ses inscriptions, notes, présences, frais et
            paiements sont conservés sans suppression. Elle reste consultable dans l’onglet « Statistiques »
            (sélecteur d’année){data.peutImprimerBulletins ? ' et ses bulletins peuvent être réimprimés ci-dessous' : ''}.
          </Alert>

          <Card
            title="Bulletins réimprimables"
            description={
              data.peutImprimerBulletins
                ? 'Choisissez une classe et une période : un PDF par élève est téléchargé.'
                : 'Aperçu des classes et périodes archivées — l’impression est réservée aux rôles disposant de la lecture des notes.'
            }
            padded={false}
          >
            {erreur ? (
              <div className="px-5 pt-4">
                <Alert>{erreur}</Alert>
              </div>
            ) : null}
            {data.classes.length === 0 || data.periodes.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="Aucune classe ou période archivée"
                description="Cette année ne contient ni classe ni période."
              />
            ) : !data.peutImprimerBulletins ? (
              <>
                <Table>
                  <thead>
                    <tr>
                      <Th>Classe</Th>
                      <Th className="text-right">Effectif</Th>
                      {data.periodes.map((periode) => (
                        <Th key={periode.id} className="text-right">
                          {periode.nom}
                        </Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.classes.map((classe) => (
                      <tr key={classe.id}>
                        <Td>
                          <span className="font-medium text-ink">{classe.nom}</span>
                          <span className="ml-1.5 text-[12px] text-muted">
                            {classe.niveau}
                            {classe.serie ? ` · série ${classe.serie}` : ''}
                          </span>
                        </Td>
                        <Td className="text-right tabular-nums">{classe.effectif}</Td>
                        {data.periodes.map((periode) => (
                          <Td key={periode.id} className="text-right text-muted">
                            —
                          </Td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </Table>
                <p className="border-t border-line px-5 py-3 text-[12px] text-muted">
                  L’impression des bulletins est réservée aux rôles disposant de la lecture des notes
                  (direction, censeur, enseignants).
                </p>
              </>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Classe</Th>
                    <Th className="text-right">Effectif</Th>
                    {data.periodes.map((periode) => (
                      <Th key={periode.id} className="text-right">
                        {periode.nom}
                      </Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.classes.map((classe) => (
                    <tr key={classe.id}>
                      <Td>
                        <span className="font-medium text-ink">{classe.nom}</span>
                        <span className="ml-1.5 text-[12px] text-muted">
                          {classe.niveau}
                          {classe.serie ? ` · série ${classe.serie}` : ''}
                        </span>
                      </Td>
                      <Td className="text-right tabular-nums">{classe.effectif}</Td>
                      {data.periodes.map((periode) => {
                        const cle = `${classe.id}:${periode.id}`;
                        return (
                          <Td key={periode.id} className="text-right">
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={telechargement === cle ? Loader2 : FileText}
                              disabled={telechargement !== null}
                              onClick={() => void telechargerBulletins(classe.id, classe.nom, periode.id, periode.nom)}
                            >
                              {telechargement === cle ? 'Génération…' : 'PDF'}
                            </Button>
                          </Td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
