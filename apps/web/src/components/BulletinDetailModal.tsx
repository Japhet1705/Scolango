import { useState } from 'react';
import { Check, Download } from 'lucide-react';
import { ApiError, telechargerFichier } from '@/lib/api';
import { useBulletinEleve, useEnregistrerAppreciation } from '@/lib/queries';
import { abregeTypeNote, formatDecimal, formatNote, libelleTypeNote, nomComplet } from '@/lib/format';
import type { BulletinEleveData } from '@/lib/types';
import {
  Alert,
  Avatar,
  BadgeMoyenne,
  Button,
  ErrorState,
  Modal,
  Skeleton,
  Table,
  Td,
  Th,
  cx,
} from '@/components/ui';

function libelleRang(rang: number | null): string {
  if (rang === null) return '—';
  return rang === 1 ? '1er' : `${rang}e`;
}

/** Zone de texte d'appréciation avec bouton d'enregistrement (masqué en lecture seule). */
function EditeurAppreciation({
  eleveId,
  periodeId,
  classeMatiereId,
  valeur,
  readOnly,
  placeholder,
}: {
  eleveId: string;
  periodeId: string;
  classeMatiereId?: string;
  valeur: string | null;
  readOnly: boolean;
  placeholder?: string;
}) {
  const [texte, setTexte] = useState(valeur ?? '');
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirme, setConfirme] = useState(false);
  const enregistrer = useEnregistrerAppreciation();
  const modifie = texte !== (valeur ?? '');

  async function sauver() {
    setErreur(null);
    setConfirme(false);
    try {
      await enregistrer.mutateAsync({
        eleveId,
        periodeId,
        classeMatiereId: classeMatiereId ?? null,
        texte,
      });
      setConfirme(true);
      window.setTimeout(() => setConfirme(false), 2500);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Enregistrement impossible. Réessayez.');
    }
  }

  if (readOnly && !valeur) {
    return <p className="text-[12.5px] text-muted italic">Aucune appréciation.</p>;
  }

  return (
    <div className="space-y-1">
      <div className="flex items-start gap-2">
        <textarea
          value={texte}
          onChange={(evenement) => setTexte(evenement.target.value)}
          placeholder={placeholder ?? 'Saisir une appréciation…'}
          rows={1}
          disabled={readOnly || enregistrer.isPending}
          readOnly={readOnly}
          aria-label={placeholder ?? 'Appréciation'}
          className={cx(
            'min-h-9 w-full resize-y rounded-md border px-2.5 py-1.5 text-[13px] leading-snug text-ink placeholder:text-muted/70 transition-colors focus:outline-none focus:ring-2',
            readOnly
              ? 'border-line bg-paper text-ink-2'
              : 'border-line-strong bg-surface hover:border-ink-2/60 focus:border-accent focus:ring-accent/25',
          )}
        />
        {!readOnly ? (
          <Button
            size="sm"
            variant={modifie ? 'primary' : 'secondary'}
            icon={Check}
            loading={enregistrer.isPending}
            disabled={!modifie}
            onClick={() => void sauver()}
            aria-label="Enregistrer l’appréciation"
            title="Enregistrer l’appréciation"
          />
        ) : null}
      </div>
      {erreur ? <p className="text-[12px] text-red">{erreur}</p> : null}
      {confirme ? <p className="text-[12px] text-ok">Appréciation enregistrée.</p> : null}
    </div>
  );
}

function ContenuBulletin({
  data,
  peutToutApprecier,
  enseignantNom,
}: {
  data: BulletinEleveData;
  peutToutApprecier: boolean;
  enseignantNom: string | null;
}) {
  const { eleve, periode } = data;
  const verrouillee = periode.verrouillee;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar prenom={eleve.prenom} nom={eleve.nom} />
          <div className="min-w-0">
            <p className="truncate text-[13.5px] font-semibold text-ink">{nomComplet(eleve)}</p>
            <p className="font-mono text-[11px] text-muted">{eleve.matricule}</p>
          </div>
        </div>
        <dl className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div>
            <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Moyenne</dt>
            <dd className="mt-1">
              <BadgeMoyenne valeur={eleve.moyenneGenerale} />
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Rang</dt>
            <dd className="mt-1 text-[13px] font-medium text-ink tabular">
              {libelleRang(eleve.rang)}
              {eleve.rang !== null ? ` / ${eleve.effectifEvalues} évalué${eleve.effectifEvalues > 1 ? 's' : ''}` : ''}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Mention</dt>
            <dd className="mt-1 text-[13px] font-medium text-ink">{eleve.mention ?? '—'}</dd>
          </div>
        </dl>
      </div>

      {verrouillee ? (
        <p className="text-[12px] text-muted">
          Période verrouillée : les notes et appréciations sont en lecture seule.
        </p>
      ) : null}

      <Table>
        <thead>
          <tr>
            <Th>Matière</Th>
            <Th className="text-center">Coef.</Th>
            <Th>Notes</Th>
            <Th className="text-right">Moyenne</Th>
            <Th className="text-right">Points</Th>
            <Th className="text-right">Rang</Th>
          </tr>
        </thead>
        <tbody>
          {eleve.matieres.map((matiere) => (
            <tr key={matiere.classeMatiereId} className="transition-colors hover:bg-surface-2/40">
              <Td>
                <span className="font-medium text-ink">{matiere.nom}</span>
                <span className="ml-1.5 rounded bg-surface-2 px-1 py-0.5 font-mono text-[10.5px] text-muted">
                  {matiere.code}
                </span>
              </Td>
              <Td className="text-center tabular">{matiere.coefficient}</Td>
              <Td>
                {matiere.notes.length === 0 ? (
                  <span className="text-[12px] text-muted">—</span>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {matiere.notes.map((note) => (
                      <span
                        key={note.id}
                        title={libelleTypeNote(note.type)}
                        className="rounded border border-line bg-paper px-1 py-0.5 font-mono text-[10.5px] whitespace-nowrap text-ink-2"
                      >
                        <span className="text-muted">{abregeTypeNote(note.type)}</span> {formatNote(note.valeur)}
                      </span>
                    ))}
                  </div>
                )}
              </Td>
              <Td className="text-right">
                <BadgeMoyenne valeur={matiere.moyenne} />
              </Td>
              <Td className="text-right tabular">
                {matiere.points === null ? '—' : formatDecimal(matiere.points, 2)}
              </Td>
              <Td className="text-right tabular">{matiere.rang ?? '—'}</Td>
            </tr>
          ))}
        </tbody>
      </Table>

      <div className="grid grid-cols-2 gap-3 rounded-md border border-line bg-paper px-3 py-2.5 text-[12.5px] sm:grid-cols-4">
        <div>
          <p className="text-muted">Total coefficients</p>
          <p className="font-mono text-[13px] text-ink tabular">{formatDecimal(eleve.totalCoefficients, 0)}</p>
        </div>
        <div>
          <p className="text-muted">Total points</p>
          <p className="font-mono text-[13px] text-ink tabular">{formatDecimal(eleve.totalPoints, 2)}</p>
        </div>
        <div>
          <p className="text-muted">Absences</p>
          <p className="text-[13px] text-ink tabular">
            {eleve.absences.total} absence{eleve.absences.total > 1 ? 's' : ''} · {eleve.absences.justifiees}{' '}
            justifiée{eleve.absences.justifiees > 1 ? 's' : ''}
          </p>
        </div>
        <div>
          <p className="text-muted">Retards</p>
          <p className="text-[13px] text-ink tabular">{eleve.absences.retards}</p>
        </div>
      </div>

      <section>
        <h3 className="text-[13px] font-semibold text-ink">Appréciations par matière</h3>
        <div className="mt-2 space-y-3">
          {eleve.matieres.map((matiere) => {
            const peutModifier =
              peutToutApprecier || (enseignantNom !== null && matiere.enseignant === enseignantNom);
            return (
              <div
                key={matiere.classeMatiereId}
                className="grid gap-1.5 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-3"
              >
                <div className="pt-1">
                  <p className="text-[12.5px] font-medium text-ink">{matiere.nom}</p>
                  <p className="text-[11px] text-muted">{matiere.enseignant ?? 'Sans enseignant'}</p>
                </div>
                <EditeurAppreciation
                  eleveId={eleve.id}
                  periodeId={periode.id}
                  classeMatiereId={matiere.classeMatiereId}
                  valeur={matiere.appreciation}
                  readOnly={verrouillee || !peutModifier}
                  placeholder={`Appréciation en ${matiere.nom}…`}
                />
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-md border border-line bg-paper p-3">
        <h3 className="text-[12.5px] font-semibold text-ink">Appréciation générale du conseil</h3>
        <div className="mt-1.5">
          <EditeurAppreciation
            eleveId={eleve.id}
            periodeId={periode.id}
            valeur={eleve.appreciationGenerale}
            readOnly={verrouillee || !peutToutApprecier}
            placeholder="Synthèse du conseil de classe…"
          />
        </div>
        {!peutToutApprecier && !eleve.appreciationGenerale ? (
          <p className="mt-1 text-[12px] text-muted">
            Réservée au censeur, au directeur et à l’administration.
          </p>
        ) : null}
      </section>
    </div>
  );
}

export function BulletinDetailModal({
  eleveId,
  periodeId,
  ouvert,
  onFermer,
  peutToutApprecier,
  enseignantNom,
}: {
  eleveId: string | null;
  periodeId: string | null;
  ouvert: boolean;
  onFermer: () => void;
  peutToutApprecier: boolean;
  enseignantNom: string | null;
}) {
  const { data, isLoading, isError, error, refetch } = useBulletinEleve(
    ouvert ? eleveId : null,
    ouvert ? periodeId : null,
  );
  const [pdfEnCours, setPdfEnCours] = useState(false);
  const [erreurPdf, setErreurPdf] = useState<string | null>(null);

  async function telecharger() {
    if (!data) return;
    setErreurPdf(null);
    setPdfEnCours(true);
    try {
      await telechargerFichier(
        `/bulletins/${encodeURIComponent(data.eleve.id)}/pdf?periodeId=${encodeURIComponent(data.periode.id)}`,
        'bulletin.pdf',
      );
    } catch (err) {
      setErreurPdf(err instanceof ApiError ? err.message : 'Téléchargement impossible. Réessayez.');
    } finally {
      setPdfEnCours(false);
    }
  }

  return (
    <Modal
      ouvert={ouvert}
      onFermer={onFermer}
      large
      titre={data ? `Bulletin de ${nomComplet(data.eleve)}` : 'Bulletin scolaire'}
      description={
        data ? `${data.classe.nom} · ${data.periode.nom} · ${data.annee.libelle}` : 'Chargement du bulletin…'
      }
      footer={
        data ? (
          <>
            <Button variant="secondary" onClick={onFermer}>
              Fermer
            </Button>
            <Button icon={Download} loading={pdfEnCours} onClick={() => void telecharger()}>
              Télécharger le PDF
            </Button>
          </>
        ) : undefined
      }
    >
      {isError ? (
        <ErrorState
          message={error instanceof ApiError ? error.message : 'Bulletin indisponible.'}
          onRetry={() => void refetch()}
        />
      ) : isLoading || !data ? (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-12" />
          <Skeleton className="h-44" />
          <Skeleton className="h-24" />
        </div>
      ) : (
        <>
          {erreurPdf ? (
            <div className="mb-3">
              <Alert>{erreurPdf}</Alert>
            </div>
          ) : null}
          <ContenuBulletin
            key={`${data.eleve.id}-${data.periode.id}`}
            data={data}
            peutToutApprecier={peutToutApprecier}
            enseignantNom={enseignantNom}
          />
        </>
      )}
    </Modal>
  );
}
