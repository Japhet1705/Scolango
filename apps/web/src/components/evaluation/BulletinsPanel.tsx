import { useState } from 'react';
import {
  ArrowDown,
  Eye,
  FileDown,
  GraduationCap,
  Target,
  TrendingUp,
} from 'lucide-react';
import { can } from '@scolango/domain';
import { ApiError, telechargerFichier } from '@/lib/api';
import { useBulletinsClasse } from '@/lib/queries';
import { formatDecimal, nomComplet } from '@/lib/format';
import type { AuthUser, ClasseItem, PeriodeItem } from '@/lib/types';
import {
  Alert,
  Avatar,
  BadgeMoyenne,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Select,
  Skeleton,
  StatCard,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { BulletinDetailModal } from '@/components/BulletinDetailModal';

function libelleRang(rang: number | null): string {
  if (rang === null) return '—';
  return rang === 1 ? '1er' : `${rang}e`;
}

export function BulletinsPanel({
  classes,
  periodes,
  user,
}: {
  classes: ClasseItem[];
  periodes: PeriodeItem[];
  user: AuthUser;
}) {
  const [classeChoisie, setClasseChoisie] = useState<string | null>(null);
  const [periodeChoisie, setPeriodeChoisie] = useState<string | null>(null);
  const [eleveOuvert, setEleveOuvert] = useState<string | null>(null);
  const [pdfEnCours, setPdfEnCours] = useState<'classe' | string | null>(null);
  const [erreurPdf, setErreurPdf] = useState<string | null>(null);

  const classe = classes.find((c) => c.id === classeChoisie) ?? classes[0];
  const avecNotes = periodes.filter((p) => p.nbNotes > 0);
  const periode =
    periodes.find((p) => p.id === periodeChoisie) ?? avecNotes[avecNotes.length - 1] ?? periodes[0];

  const bulletins = useBulletinsClasse(classe?.id ?? null, periode?.id ?? null);
  const data = bulletins.data;

  const peutToutApprecier = can(user.role, 'notes.verrouiller');
  const enseignantNom = user.role === 'enseignant' ? `${user.prenom} ${user.nom}` : null;

  async function telechargerLot() {
    if (!classe || !periode) return;
    setErreurPdf(null);
    setPdfEnCours('classe');
    try {
      await telechargerFichier(
        `/bulletins/classe/${encodeURIComponent(classe.id)}/pdf?periodeId=${encodeURIComponent(periode.id)}`,
        'bulletins.pdf',
      );
    } catch (err) {
      setErreurPdf(err instanceof ApiError ? err.message : 'Téléchargement impossible. Réessayez.');
    } finally {
      setPdfEnCours(null);
    }
  }

  async function telechargerListeMoyennes() {
    if (!classe) return;
    setErreurPdf(null);
    setPdfEnCours('liste');
    try {
      await telechargerFichier(
        `/bulletins/classe/${encodeURIComponent(classe.id)}/liste-moyennes/pdf`,
        'liste-moyennes.pdf',
      );
    } catch (err) {
      setErreurPdf(err instanceof ApiError ? err.message : 'Téléchargement impossible. Réessayez.');
    } finally {
      setPdfEnCours(null);
    }
  }

  async function telechargerMoyennesMatieres() {
    if (!classe || !periode) return;
    setErreurPdf(null);
    setPdfEnCours('matieres');
    try {
      await telechargerFichier(
        `/bulletins/classe/${encodeURIComponent(classe.id)}/moyennes-matieres/pdf?periodeId=${encodeURIComponent(periode.id)}`,
        'moyennes-matieres.pdf',
      );
    } catch (err) {
      setErreurPdf(err instanceof ApiError ? err.message : 'Téléchargement impossible. Réessayez.');
    } finally {
      setPdfEnCours(null);
    }
  }

  async function telechargerEleve(eleveId: string) {
    if (!periode) return;
    setErreurPdf(null);
    setPdfEnCours(eleveId);
    try {
      await telechargerFichier(
        `/bulletins/${encodeURIComponent(eleveId)}/pdf?periodeId=${encodeURIComponent(periode.id)}`,
        'bulletin.pdf',
      );
    } catch (err) {
      setErreurPdf(err instanceof ApiError ? err.message : 'Téléchargement impossible. Réessayez.');
    } finally {
      setPdfEnCours(null);
    }
  }

  if (classes.length === 0 || periodes.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={GraduationCap}
          title={classes.length === 0 ? 'Aucune classe ouverte' : 'Aucune période configurée'}
          description={
            classes.length === 0
              ? 'Créez une classe et saisissez des notes pour éditer des bulletins.'
              : 'Définissez au moins une période (trimestre, semestre…) dans l’onglet Périodes.'
          }
        />
      </Card>
    );
  }

  const tries = data
    ? [...data.eleves].sort(
        (a, b) =>
          (a.rang ?? Number.MAX_SAFE_INTEGER) - (b.rang ?? Number.MAX_SAFE_INTEGER) ||
          a.nom.localeCompare(b.nom, 'fr'),
      )
    : [];
  const evalues = data ? data.eleves.filter((e) => e.moyenneGenerale !== null) : [];

  return (
    <div className="space-y-4">
      <Card padded={false}>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
          <Select
            label="Classe"
            value={classe?.id ?? ''}
            onChange={(evenement) => setClasseChoisie(evenement.target.value)}
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom} · {c.effectif} élève{c.effectif > 1 ? 's' : ''}
              </option>
            ))}
          </Select>
          <Select
            label="Période"
            value={periode?.id ?? ''}
            onChange={(evenement) => setPeriodeChoisie(evenement.target.value)}
          >
            {periodes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom}
                {p.nbNotes > 0 ? ` · ${p.nbNotes} note${p.nbNotes > 1 ? 's' : ''}` : ' · aucune note'}
                {p.verrouillee ? ' · verrouillée' : ''}
              </option>
            ))}
          </Select>
          <Button
            variant="secondary"
            icon={FileDown}
            loading={pdfEnCours === 'classe'}
            disabled={!data || data.eleves.length === 0 || pdfEnCours !== null}
            onClick={() => void telechargerLot()}
          >
            Tous les bulletins (PDF)
          </Button>
          <Button
            variant="secondary"
            icon={FileDown}
            loading={pdfEnCours === 'liste'}
            disabled={!data || data.eleves.length === 0 || pdfEnCours !== null}
            onClick={() => void telechargerListeMoyennes()}
          >
            Liste des moyennes (PDF)
          </Button>
          <Button
            variant="secondary"
            icon={FileDown}
            loading={pdfEnCours === 'matieres'}
            disabled={!data || data.eleves.length === 0 || pdfEnCours !== null}
            onClick={() => void telechargerMoyennesMatieres()}
          >
            Moyennes par matière (PDF)
          </Button>
        </div>
        {erreurPdf ? (
          <div className="px-4 pb-3">
            <Alert>{erreurPdf}</Alert>
          </div>
        ) : null}
      </Card>

      {bulletins.isError ? (
        <Card>
          <ErrorState
            message={bulletins.error instanceof ApiError ? bulletins.error.message : 'Bulletins indisponibles.'}
            onRetry={() => void bulletins.refetch()}
          />
        </Card>
      ) : bulletins.isLoading || !data ? (
        <div className="space-y-4" aria-busy="true">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[122px]" />
            ))}
          </div>
          <Skeleton className="h-72" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Moyenne de classe"
              value={data.statistiques.moyenneClasse === null ? '—' : formatDecimal(data.statistiques.moyenneClasse, 2)}
              hint={`${evalues.length} élève${evalues.length > 1 ? 's' : ''} évalué${evalues.length > 1 ? 's' : ''} sur ${data.classe.effectif}`}
              icon={TrendingUp}
            />
            <StatCard
              label="Taux de réussite"
              value={data.statistiques.tauxReussite === null ? '—' : `${formatDecimal(data.statistiques.tauxReussite, 1)} %`}
              hint="Élèves à 10/20 ou plus"
              icon={Target}
            />
            <StatCard
              label="Plus forte moyenne"
              value={data.statistiques.max === null ? '—' : formatDecimal(data.statistiques.max, 2)}
              hint={data.statistiques.min === null ? undefined : `Écart de ${formatDecimal((data.statistiques.max ?? 0) - data.statistiques.min, 2)} points avec la plus faible`}
              icon={GraduationCap}
            />
            <StatCard
              label="Plus faible moyenne"
              value={data.statistiques.min === null ? '—' : formatDecimal(data.statistiques.min, 2)}
              hint={
                data.statistiques.max === null || data.statistiques.min === null
                  ? undefined
                  : `Écart de ${formatDecimal(data.statistiques.max - data.statistiques.min, 2)} points avec la plus forte`
              }
              icon={ArrowDown}
            />
          </div>

          <Card
            padded={false}
            title={`Classement — ${data.classe.nom}`}
            description={`${data.periode.nom} · ${data.annee.libelle} · ${data.eleves.length} élève${data.eleves.length > 1 ? 's' : ''}`}
          >
            {evalues.length === 0 ? (
              <EmptyState
                icon={GraduationCap}
                title="Aucune note pour cette période"
                description="Saisissez des notes dans l’onglet « Saisie des notes » pour voir apparaître le classement et les bulletins."
              />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th className="w-16">Rang</Th>
                    <Th>Élève</Th>
                    <Th className="text-right">Moyenne</Th>
                    <Th className="hidden md:table-cell">Mention</Th>
                    <Th className="hidden lg:table-cell">Appréciation générale</Th>
                    <Th className="text-right">Actions</Th>
                  </tr>
                </thead>
                <tbody>
                  {tries.map((eleve) => (
                    <tr key={eleve.id} className="transition-colors hover:bg-surface-2/40">
                      <Td>
                        <span className="font-mono text-[13px] font-semibold text-ink tabular">
                          {libelleRang(eleve.rang)}
                        </span>
                      </Td>
                      <Td>
                        <div className="flex items-center gap-2.5">
                          <Avatar prenom={eleve.prenom} nom={eleve.nom} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-ink">{nomComplet(eleve)}</p>
                            <p className="font-mono text-[10.5px] text-muted">{eleve.matricule}</p>
                          </div>
                        </div>
                      </Td>
                      <Td className="text-right">
                        <BadgeMoyenne valeur={eleve.moyenneGenerale} />
                      </Td>
                      <Td className="hidden md:table-cell">
                        <span className="text-[12.5px] text-ink-2">{eleve.mention ?? '—'}</span>
                      </Td>
                      <Td className="hidden lg:table-cell">
                        <p className="max-w-[260px] truncate text-[12.5px] text-muted" title={eleve.appreciationGenerale ?? undefined}>
                          {eleve.appreciationGenerale ?? '—'}
                        </p>
                      </Td>
                      <Td className="text-right whitespace-nowrap">
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={Eye}
                          onClick={() => setEleveOuvert(eleve.id)}
                        >
                          Bulletin
                        </Button>
                        <IconButton
                          label={`Télécharger le bulletin PDF de ${nomComplet(eleve)}`}
                          icon={FileDown}
                          disabled={pdfEnCours !== null}
                          onClick={() => void telechargerEleve(eleve.id)}
                        />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </>
      )}

      <BulletinDetailModal
        eleveId={eleveOuvert}
        periodeId={periode?.id ?? null}
        ouvert={eleveOuvert !== null}
        onFermer={() => setEleveOuvert(null)}
        peutToutApprecier={peutToutApprecier}
        enseignantNom={enseignantNom}
      />
    </div>
  );
}
