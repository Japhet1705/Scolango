import { useState, type ReactNode } from 'react';
import { CalendarCheck, Save, Users } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useAppel, useEnregistrerAppel } from '@/lib/queries';
import { dateLocaleIso, formatDateLongue, nomComplet } from '@/lib/format';
import type { AppelEleve, AppelJour, ClasseItem, StatutPresence } from '@/lib/types';
import {
  Alert,
  Avatar,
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
  cx,
} from '@/components/ui';

interface EtatLigne {
  statut: StatutPresence;
  motif: string;
  justifie: boolean;
}

function etatDepuis(eleve: AppelEleve): EtatLigne {
  return { statut: eleve.statut ?? 'present', motif: eleve.motif ?? '', justifie: eleve.justifie };
}

function etatsEgaux(a: EtatLigne, b: EtatLigne): boolean {
  if (a.statut !== b.statut) return false;
  if (a.statut === 'present') return true;
  return a.motif.trim() === b.motif.trim() && a.justifie === b.justifie;
}

function BlocChiffre({
  label,
  valeur,
  ton,
}: {
  label: string;
  valeur: number | string;
  ton?: 'ok' | 'danger' | 'warn';
}) {
  const couleurs = { ok: 'text-ok', danger: 'text-red', warn: 'text-amber' } as const;
  return (
    <div className="bg-surface px-4 py-3">
      <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">{label}</p>
      <p
        className={cx(
          'mt-1.5 text-[18px] leading-none font-semibold tabular',
          ton ? couleurs[ton] : 'text-ink',
        )}
      >
        {valeur}
      </p>
    </div>
  );
}

function BoutonStatut({
  actif,
  ton,
  disabled,
  onClick,
  children,
}: {
  actif: boolean;
  ton: 'ok' | 'danger' | 'warn';
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const actifs = {
    ok: 'border-ok/30 bg-ok-soft text-ok',
    danger: 'border-red/30 bg-red-soft text-red',
    warn: 'border-amber/30 bg-amber-soft text-amber',
  } as const;
  return (
    <button
      type="button"
      aria-pressed={actif}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'rounded px-2.5 py-1 text-[12px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60',
        actif
          ? `border ${actifs[ton]}`
          : 'border border-transparent text-muted hover:bg-surface-2 hover:text-ink',
      )}
    >
      {children}
    </button>
  );
}

/** Grille d'appel éditable (état local des statuts, motifs et justifications). */
function AppelGrille({ appel }: { appel: AppelJour }) {
  const enregistrer = useEnregistrerAppel();
  const [lignes, setLignes] = useState<Record<string, EtatLigne>>(() =>
    Object.fromEntries(appel.eleves.map((eleve) => [eleve.id, etatDepuis(eleve)])),
  );
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);

  const etatDe = (eleve: AppelEleve): EtatLigne => lignes[eleve.id] ?? etatDepuis(eleve);
  const modifie = appel.eleves.some((eleve) => !etatsEgaux(etatDe(eleve), etatDepuis(eleve)));
  const aFaire = appel.statistiques.nonAppeles > 0;
  const modifiable = appel.peutSaisir;

  const compteurs = appel.eleves.reduce(
    (acc, eleve) => {
      const { statut } = etatDe(eleve);
      if (statut === 'present') acc.presents += 1;
      else if (statut === 'absent') acc.absents += 1;
      else acc.retards += 1;
      return acc;
    },
    { presents: 0, absents: 0, retards: 0 },
  );

  function maj(eleveId: string, changement: Partial<EtatLigne>) {
    setSucces(null);
    setErreur(null);
    setLignes((precedentes) => {
      const eleve = appel.eleves.find((e) => e.id === eleveId)!;
      const courant = precedentes[eleveId] ?? etatDepuis(eleve);
      return { ...precedentes, [eleveId]: { ...courant, ...changement } };
    });
  }

  function toutPresent() {
    setSucces(null);
    setErreur(null);
    setLignes(
      Object.fromEntries(
        appel.eleves.map((eleve) => [
          eleve.id,
          { statut: 'present' as StatutPresence, motif: '', justifie: false },
        ]),
      ),
    );
  }

  async function sauver() {
    setErreur(null);
    setSucces(null);
    const aEnvoyer = appel.eleves
      .filter((eleve) => aFaire || !etatsEgaux(etatDe(eleve), etatDepuis(eleve)))
      .map((eleve) => {
        const etat = etatDe(eleve);
        return {
          eleveId: eleve.id,
          statut: etat.statut,
          motif: etat.statut === 'present' ? null : etat.motif.trim() || null,
          justifie: etat.statut === 'present' ? false : etat.justifie,
        };
      });
    if (aEnvoyer.length === 0) return;
    try {
      const resultat = await enregistrer.mutateAsync({
        classeId: appel.classe.id,
        date: appel.date,
        creneauId: appel.creneau?.id ?? null,
        lignes: aEnvoyer,
      });
      const { presents, absents, retards } = resultat.statistiques;
      setSucces(
        `Appel enregistré : ${presents} présent${presents > 1 ? 's' : ''}, ${absents} absent${absents > 1 ? 's' : ''}, ${retards} retard${retards > 1 ? 's' : ''}.`,
      );
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Enregistrement impossible. Réessayez.');
    }
  }

  const creneau = appel.creneau;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-2.5">
        <p className="text-[12.5px] text-muted">
          <span className="font-medium text-ink-2">{appel.classe.nom}</span> · {formatDateLongue(appel.date)}
          {creneau
            ? ` · ${creneau.heureDebut}–${creneau.heureFin} · ${creneau.matiere.nom} (${creneau.matiere.code})${creneau.enseignant ? ` · ${creneau.enseignant.prenom} ${creneau.enseignant.nom}` : ''}${creneau.salle ? ` · ${creneau.salle}` : ''}`
            : ' · appel de la journée (sans créneau)'}
        </p>
        <Badge tone={aFaire ? 'warn' : 'ok'}>{aFaire ? 'Appel à faire' : 'Appel enregistré'}</Badge>
      </div>

      <div className="grid grid-cols-2 gap-px border-b border-line bg-line sm:grid-cols-4">
        <BlocChiffre label="Présents" valeur={compteurs.presents} ton="ok" />
        <BlocChiffre label="Absents" valeur={compteurs.absents} ton="danger" />
        <BlocChiffre label="Retards" valeur={compteurs.retards} ton="warn" />
        <BlocChiffre
          label="Non enregistrés"
          valeur={`${appel.statistiques.nonAppeles} / ${appel.statistiques.effectif}`}
        />
      </div>

      {!appel.peutSaisir ? (
        <div className="px-4 pt-3">
          <Alert tone="warn">
            Votre rôle permet de consulter l’appel sans l’enregistrer : la saisie est désactivée.
          </Alert>
        </div>
      ) : !appel.jourOuvre ? (
        <div className="px-4 pt-3">
          <Alert tone="warn">
            Cette date tombe un dimanche : aucun cours n’est planifié ce jour-là. Choisissez une date du
            lundi au samedi.
          </Alert>
        </div>
      ) : null}

      {erreur || succes ? (
        <div className="space-y-2 px-4 pt-3">
          {erreur ? <Alert>{erreur}</Alert> : null}
          {succes ? (
            <div
              role="status"
              className="rounded-md border border-ok/20 bg-ok-soft px-3 py-2 text-[13px] text-ok"
            >
              {succes}
            </div>
          ) : null}
        </div>
      ) : null}

      <Table>
        <thead>
          <tr>
            <Th>Élève</Th>
            <Th>Statut</Th>
            <Th className="text-right">Enregistrement</Th>
          </tr>
        </thead>
        <tbody>
          {appel.eleves.map((eleve) => {
            const etat = etatDe(eleve);
            return (
              <tr key={eleve.id} className="transition-colors hover:bg-surface-2/40">
                <Td>
                  <div className="flex items-center gap-2.5">
                    <Avatar prenom={eleve.prenom} nom={eleve.nom} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{nomComplet(eleve)}</p>
                      <p className="font-mono text-[10.5px] text-muted">{eleve.matricule}</p>
                    </div>
                  </div>
                </Td>
                <Td>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <div
                      className="inline-flex rounded-md border border-line bg-paper p-0.5"
                      role="group"
                      aria-label={`Statut de ${nomComplet(eleve)}`}
                    >
                      <BoutonStatut
                        actif={etat.statut === 'present'}
                        ton="ok"
                        disabled={!modifiable}
                        onClick={() => maj(eleve.id, { statut: 'present' })}
                      >
                        Présent
                      </BoutonStatut>
                      <BoutonStatut
                        actif={etat.statut === 'absent'}
                        ton="danger"
                        disabled={!modifiable}
                        onClick={() => maj(eleve.id, { statut: 'absent' })}
                      >
                        Absent
                      </BoutonStatut>
                      <BoutonStatut
                        actif={etat.statut === 'retard'}
                        ton="warn"
                        disabled={!modifiable}
                        onClick={() => maj(eleve.id, { statut: 'retard' })}
                      >
                        Retard
                      </BoutonStatut>
                    </div>
                    {etat.statut !== 'present' ? (
                      <>
                        <input
                          type="text"
                          value={etat.motif}
                          onChange={(evenement) => maj(eleve.id, { motif: evenement.target.value })}
                          disabled={!modifiable}
                          placeholder="Motif (facultatif)"
                          aria-label={`Motif pour ${nomComplet(eleve)}`}
                          maxLength={120}
                          className="h-8 w-56 rounded-md border border-line-strong bg-surface px-2 text-[12.5px] text-ink placeholder:text-muted/70 focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none disabled:cursor-not-allowed disabled:bg-paper"
                        />
                        <label className="inline-flex items-center gap-1.5 text-[12px] text-ink-2">
                          <input
                            type="checkbox"
                            checked={etat.justifie}
                            onChange={(evenement) => maj(eleve.id, { justifie: evenement.target.checked })}
                            disabled={!modifiable}
                            className="h-3.5 w-3.5"
                            style={{ accentColor: 'var(--accent)' }}
                          />
                          Justifié{etat.statut === 'absent' ? 'e' : ''}
                        </label>
                      </>
                    ) : null}
                  </div>
                </Td>
                <Td className="text-right">
                  {eleve.presenceId ? (
                    <Badge tone="ok">Enregistré</Badge>
                  ) : (
                    <Badge tone="neutral">Non enregistré</Badge>
                  )}
                </Td>
              </tr>
            );
          })}
          {appel.eleves.length === 0 ? (
            <tr>
              <td colSpan={3} className="px-5 py-8 text-center text-[13px] text-muted">
                Aucun élève actif dans cette classe.
              </td>
            </tr>
          ) : null}
        </tbody>
      </Table>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
        <p className="text-[12.5px] text-muted">
          {modifie
            ? 'Modifications non enregistrées.'
            : aFaire
              ? `Aucun appel enregistré pour cette séance : les élèves non modifiés seront marqués présents.`
              : 'Appel à jour.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={Users}
            disabled={!modifiable || enregistrer.isPending}
            onClick={toutPresent}
          >
            Tout présent
          </Button>
          <Button
            size="sm"
            icon={Save}
            loading={enregistrer.isPending}
            disabled={!modifiable || (!modifie && !aFaire)}
            onClick={() => void sauver()}
          >
            Enregistrer l’appel
          </Button>
        </div>
      </div>
    </div>
  );
}

export function AppelPanel({ classes }: { classes: ClasseItem[] }) {
  const [classeChoisie, setClasseChoisie] = useState<string | null>(null);
  const [date, setDate] = useState<string>(() => dateLocaleIso());
  const [creneauChoisi, setCreneauChoisi] = useState<string | null>(null);

  const classe = classes.find((c) => c.id === classeChoisie) ?? classes[0];
  const parametresJour = classe ? { classeId: classe.id, date, creneauId: null } : null;
  const grilleJour = useAppel(parametresJour);
  const creneauValide =
    creneauChoisi && grilleJour.data?.creneauxJour.some((c) => c.id === creneauChoisi)
      ? creneauChoisi
      : null;
  const grille = useAppel(
    classe && creneauValide ? { classeId: classe.id, date, creneauId: creneauValide } : parametresJour,
  );

  if (classes.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={CalendarCheck}
          title="Aucune classe ouverte"
          description="Créez une classe et inscrivez des élèves pour pouvoir faire l’appel."
        />
      </Card>
    );
  }

  return (
    <Card padded={false}>
      <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-3">
        <Select
          label="Classe"
          value={classe?.id ?? ''}
          onChange={(evenement) => {
            setClasseChoisie(evenement.target.value);
            setCreneauChoisi(null);
          }}
        >
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom} · {c.effectif} élève{c.effectif > 1 ? 's' : ''}
            </option>
          ))}
        </Select>
        <div className="space-y-1.5">
          <label htmlFor="appel-date" className="block text-[13px] font-medium text-ink-2">
            Date
          </label>
          <input
            id="appel-date"
            type="date"
            value={date}
            onChange={(evenement) => {
              setDate(evenement.target.value || dateLocaleIso());
              setCreneauChoisi(null);
            }}
            className="h-9 w-full rounded-md border border-line-strong bg-surface px-2.5 text-[13px] text-ink transition-colors hover:border-ink-2/60 focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
          />
        </div>
        <Select
          label="Séance"
          value={creneauValide ?? ''}
          onChange={(evenement) => setCreneauChoisi(evenement.target.value || null)}
          disabled={!grilleJour.data}
        >
          <option value="">Journée entière (sans créneau)</option>
          {(grilleJour.data?.creneauxJour ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.heureDebut}–{c.heureFin} · {c.matiere.nom} ({c.matiere.code})
            </option>
          ))}
        </Select>
      </div>

      {grille.isError ? (
        <ErrorState
          message={grille.error instanceof ApiError ? grille.error.message : 'Grille d’appel indisponible.'}
          onRetry={() => void grille.refetch()}
        />
      ) : grille.isLoading || !grille.data ? (
        <div className="space-y-3 p-5" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      ) : (
        <AppelGrille
          key={`${grille.data.classe.id}|${grille.data.date}|${grille.data.creneau?.id ?? 'journee'}`}
          appel={grille.data}
        />
      )}
    </Card>
  );
}
