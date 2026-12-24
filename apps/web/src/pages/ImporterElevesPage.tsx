import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, CheckCircle2, Download, FileSpreadsheet, Upload, XCircle } from 'lucide-react';
import { COLONNES_IMPORT_ELEVES, modeleCsvImportEleves } from '@scolango/domain';
import { ApiError } from '@/lib/api';
import { useClasses, useImporterEleves } from '@/lib/queries';
import type { RapportImportEleves } from '@/lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LienBouton,
  PageHeader,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';

const COLONNES_OBLIGATOIRES = ['nom', 'prenom', 'sexe', 'dateNaissance'];

function telechargerModele() {
  const blob = new Blob([modeleCsvImportEleves()], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = 'modele-import-eleves-scolango.csv';
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  URL.revokeObjectURL(url);
}

export function ImporterElevesPage() {
  const { data: classesData, isLoading, isError, refetch } = useClasses();
  const importer = useImporterEleves();

  const [csv, setCsv] = useState('');
  const [nomFichier, setNomFichier] = useState('');
  const [classeDefaut, setClasseDefaut] = useState('');
  const [rapport, setRapport] = useState<RapportImportEleves | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const classes = classesData?.data ?? [];
  const anneeId = classesData?.anneeScolaireId ?? '';
  const enCours = importer.isPending;

  async function lireFichier(fichier: File | undefined) {
    if (!fichier) return;
    setErreur(null);
    setRapport(null);
    setNomFichier(fichier.name);
    try {
      setCsv(await fichier.text());
    } catch {
      setErreur('Impossible de lire le fichier choisi.');
    }
  }

  async function analyser() {
    setErreur(null);
    try {
      const resultat = await importer.mutateAsync({
        csv,
        anneeScolaireId: anneeId,
        ...(classeDefaut ? { classeId: classeDefaut } : {}),
        dryRun: true,
      });
      setRapport(resultat);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Analyse impossible. Réessayez.');
    }
  }

  async function lancerImport() {
    setErreur(null);
    try {
      const resultat = await importer.mutateAsync({
        csv,
        anneeScolaireId: anneeId,
        ...(classeDefaut ? { classeId: classeDefaut } : {}),
      });
      setRapport(resultat);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Import impossible. Réessayez.');
    }
  }

  const actionsEntete = (
    <LienBouton to="/eleves" variant="secondary" icon={ArrowLeft}>
      Retour aux élèves
    </LienBouton>
  );

  if (isLoading) {
    return (
      <div>
        <PageHeader eyebrow="Scolarité" title="Importer des élèves" actions={actionsEntete} />
        <Skeleton className="h-[320px]" />
      </div>
    );
  }

  if (isError || !classesData) {
    return (
      <div>
        <PageHeader eyebrow="Scolarité" title="Importer des élèves" actions={actionsEntete} />
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  }

  if (!anneeId || classes.length === 0) {
    return (
      <div>
        <PageHeader eyebrow="Scolarité" title="Importer des élèves" actions={actionsEntete} />
        <Card>
          <EmptyState
            icon={FileSpreadsheet}
            title="Aucune classe pour l’année active"
            description="Créez d’abord au moins une classe : chaque élève importé doit être rattaché à une classe."
            action={
              <LienBouton to="/classes/nouvelle">Créer une classe</LienBouton>
            }
          />
        </Card>
      </div>
    );
  }

  const lignes = rapport?.lignes ?? [];
  const dejaImporte = (rapport?.importes ?? 0) > 0;

  return (
    <div>
      <PageHeader
        eyebrow="Scolarité"
        title="Importer des élèves"
        description="Fichier CSV compatible Excel / LibreOffice — chaque ligne est vérifiée avant l’enregistrement et les erreurs sont listées ligne par ligne."
        actions={actionsEntete}
      />

      <div className="space-y-4">
        <Card
          title="1 · Fichier CSV"
          description="Séparateur ; , ou tabulation détecté automatiquement. Ligne d’en-tête obligatoire."
          actions={
            <Button variant="secondary" size="sm" icon={Download} onClick={telechargerModele}>
              Télécharger le modèle
            </Button>
          }
        >
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
            <div className="space-y-3">
              <div className="rounded-md border border-dashed border-line-strong bg-paper px-4 py-4">
                <label className="flex cursor-pointer flex-col items-start gap-1.5">
                  <span className="inline-flex items-center gap-2 text-[13.5px] font-medium text-ink">
                    <Upload size={15} aria-hidden="true" /> Choisir un fichier .csv
                  </span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="mt-1 block w-full text-[12.5px] text-muted file:mr-3 file:rounded-md file:border file:border-line-strong file:bg-surface file:px-2.5 file:py-1.5 file:text-[12.5px] file:font-medium file:text-ink"
                    onChange={(e) => void lireFichier(e.target.files?.[0])}
                  />
                  <span className="text-[12px] text-muted">
                    {nomFichier ? `Fichier sélectionné : ${nomFichier}` : 'Aucun fichier sélectionné'}
                  </span>
                </label>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="csv-colle" className="block text-[13px] font-medium text-ink-2">
                  …ou collez le contenu CSV ici
                </label>
                <textarea
                  id="csv-colle"
                  value={csv}
                  onChange={(e) => {
                    setCsv(e.target.value);
                    setNomFichier('');
                    setRapport(null);
                  }}
                  rows={5}
                  spellCheck={false}
                  placeholder={`nom;prenom;sexe;dateNaissance;classe\nKouassi;Aya;F;15/03/2012;6e A`}
                  className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 font-mono text-[12px] text-ink placeholder:text-muted/70 focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-3">
              <Select
                label="Classe par défaut (si la colonne « classe » est vide)"
                value={classeDefaut}
                onChange={(e) => setClasseDefaut(e.target.value)}
              >
                <option value="">Aucune — exiger la colonne « classe »</option>
                {classes.map((classe) => (
                  <option key={classe.id} value={classe.id}>
                    {classe.nom}
                  </option>
                ))}
              </Select>
              <div className="rounded-md border border-line bg-paper px-3 py-2 text-[12px] leading-relaxed text-muted">
                <p className="font-medium text-ink-2">Colonnes reconnues</p>
                <p className="mt-1 font-mono text-[11px] break-words">
                  {COLONNES_IMPORT_ELEVES.join(' · ')}
                </p>
                <p className="mt-1">
                  Obligatoires :{' '}
                  <span className="font-mono text-ink-2">{COLONNES_OBLIGATOIRES.join(', ')}</span>. Dates
                  acceptées : AAAA-MM-JJ ou JJ/MM/AAAA.
                </p>
              </div>
              <Button icon={FileSpreadsheet} loading={enCours && !dejaImporte} disabled={csv.trim().length === 0 || enCours} onClick={() => void analyser()}>
                Analyser le fichier
              </Button>
            </div>
          </div>

          {erreur ? (
            <div className="mt-4">
              <Alert>{erreur}</Alert>
            </div>
          ) : null}
        </Card>

        {rapport ? (
          <Card
            title={rapport.importes > 0 ? '3 · Import terminé' : '2 · Vérification'}
            description={
              rapport.importes > 0
                ? `${rapport.importes} élève${rapport.importes > 1 ? 's' : ''} enregistré${rapport.importes > 1 ? 's' : ''} · ${rapport.invalides} ligne${rapport.invalides > 1 ? 's' : ''} ignorée${rapport.invalides > 1 ? 's' : ''}`
                : `${rapport.total} ligne${rapport.total > 1 ? 's' : ''} analysée${rapport.total > 1 ? 's' : ''} · ${rapport.valides} valide${rapport.valides > 1 ? 's' : ''} · ${rapport.invalides} en erreur`
            }
          >
            {rapport.colonnesManquantes.length > 0 ? (
              <div className="mb-3">
                <Alert>
                  Colonnes obligatoires manquantes :{' '}
                  <span className="font-mono">{rapport.colonnesManquantes.join(', ')}</span>. Aucune ligne ne
                  pourra être importée en l’état.
                </Alert>
              </div>
            ) : null}
            {rapport.colonnesIgnorees.length > 0 ? (
              <p className="mb-3 text-[12.5px] text-muted">
                Colonnes ignorées (non reconnues) : <span className="font-mono">{rapport.colonnesIgnorees.join(', ')}</span>
              </p>
            ) : null}

            {rapport.crees && rapport.crees.length > 0 ? (
              <div className="mb-4 rounded-md border border-ok/30 bg-ok-soft px-4 py-3">
                <p className="flex items-center gap-2 text-[13px] font-medium text-ok">
                  <CheckCircle2 size={15} aria-hidden="true" /> {rapport.crees.length} élève
                  {rapport.crees.length > 1 ? 's' : ''} inscrit{rapport.crees.length > 1 ? 's' : ''} avec un
                  matricule
                </p>
                <ul className="mt-2 grid gap-1 text-[12.5px] text-ink-2 sm:grid-cols-2">
                  {rapport.crees.map((cree) => (
                    <li key={cree.id} className="flex items-center gap-2">
                      <span className="font-mono text-[11.5px] text-ok">{cree.matricule}</span>
                      <Link
                        to="/eleves/$eleveId"
                        params={{ eleveId: cree.id }}
                        className="truncate font-medium hover:underline"
                      >
                        {cree.prenom} {cree.nom}
                      </Link>
                      <span className="text-muted">· {cree.classe}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {lignes.length === 0 ? (
              <EmptyState
                icon={FileSpreadsheet}
                title="Aucune ligne de données"
                description="Le fichier ne contient que l’en-tête ou aucune ligne exploitable."
              />
            ) : (
              <div className="max-h-[440px] overflow-y-auto rounded-md border border-line">
                <Table>
                  <thead>
                    <tr>
                      <Th>Ligne</Th>
                      <Th>Élève</Th>
                      <Th className="hidden sm:table-cell">Naissance</Th>
                      <Th>Classe</Th>
                      <Th>Statut</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {lignes.map((ligne) => (
                      <tr key={ligne.numero} className={ligne.valide ? undefined : 'bg-red-soft/30'}>
                        <Td>
                          <span className="font-mono text-[12px] text-muted">{ligne.numero}</span>
                        </Td>
                        <Td>
                          <span className="font-medium text-ink">
                            {ligne.eleve.prenom || '—'} {ligne.eleve.nom || '—'}
                          </span>
                          <span className="block font-mono text-[11px] text-muted">
                            {ligne.eleve.sexe || '—'}
                          </span>
                        </Td>
                        <Td className="hidden sm:table-cell">
                          <span className="font-mono text-[12px] text-muted">{ligne.eleve.dateNaissance || '—'}</span>
                        </Td>
                        <Td>
                          <span className="text-[12.5px] text-ink-2">{ligne.classe || '—'}</span>
                        </Td>
                        <Td>
                          {ligne.valide ? (
                            <Badge tone="ok">
                              <CheckCircle2 size={11} aria-hidden="true" /> Valide
                            </Badge>
                          ) : (
                            <div>
                              <Badge tone="danger">
                                <XCircle size={11} aria-hidden="true" /> {ligne.erreurs.length} erreur
                                {ligne.erreurs.length > 1 ? 's' : ''}
                              </Badge>
                              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12px] leading-snug text-red">
                                {ligne.erreurs.map((message, index) => (
                                  <li key={index}>{message}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}

            {!dejaImporte && rapport.valides > 0 && rapport.colonnesManquantes.length === 0 ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-paper px-4 py-3">
                <p className="text-[13px] text-ink-2">
                  Seules les <span className="font-medium text-ink">{rapport.valides}</span> ligne
                  {rapport.valides > 1 ? 's' : ''} valide{rapport.valides > 1 ? 's' : ''} seront importées ;
                  les lignes en erreur sont ignorées et restent dans le fichier pour correction.
                </p>
                <Button icon={Upload} loading={enCours} onClick={() => void lancerImport()}>
                  Importer {rapport.valides} élève{rapport.valides > 1 ? 's' : ''}
                </Button>
              </div>
            ) : null}
            {!dejaImporte && rapport.valides === 0 && rapport.total > 0 && rapport.colonnesManquantes.length === 0 ? (
              <p className="mt-4 text-[13px] text-amber">
                Aucune ligne valide : corrigez le fichier puis relancez l’analyse.
              </p>
            ) : null}
          </Card>
        ) : null}
      </div>
    </div>
  );
}
