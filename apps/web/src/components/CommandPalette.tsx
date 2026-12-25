import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { CornerDownLeft, Layers, LayoutGrid, Search, UserRound, type LucideIcon } from 'lucide-react';
import { can } from '@scolango/domain';
import { useAuth } from '@/lib/auth';
import { NAVIGATION } from '@/lib/navigation';
import { useClasses, useEleves } from '@/lib/queries';
import { cx } from '@/components/ui';

type Groupe = 'Écrans' | 'Classes' | 'Élèves';

interface Resultat {
  id: string;
  groupe: Groupe;
  label: string;
  sousTitre: string;
  icone: LucideIcon;
  action: () => void;
}

const normaliser = (texte: string): string =>
  texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const GROUPES: Groupe[] = ['Écrans', 'Classes', 'Élèves'];

/**
 * Palette de commandes (Ctrl+K / Cmd+K) — P6.5, lot 3 (L3.5) et lot 5 (L5.4) :
 * accès rapide aux écrans, aux classes et aux élèves (recherche serveur).
 */
export function CommandPalette({ ouverte, onFermer }: { ouverte: boolean; onFermer: () => void }) {
  const { auth } = useAuth();
  const navigate = useNavigate();
  const [requete, setRequete] = useState('');
  const [terme, setTerme] = useState('');
  const [actif, setActif] = useState(0);
  const champRef = useRef<HTMLInputElement>(null);
  const listeRef = useRef<HTMLDivElement>(null);

  // Recherche élève différée (anti-rebond)
  useEffect(() => {
    const minuteur = window.setTimeout(() => setTerme(requete.trim()), 180);
    return () => window.clearTimeout(minuteur);
  }, [requete]);

  useEffect(() => {
    if (!ouverte) return undefined;
    setRequete('');
    setTerme('');
    setActif(0);
    const minuteur = window.setTimeout(() => champRef.current?.focus(), 20);
    return () => window.clearTimeout(minuteur);
  }, [ouverte]);

  /** Remet la sélection en haut quand les résultats changent. */
  useEffect(() => {
    setActif(0);
  }, [terme, ouverte]);

  useEffect(() => {
    if (!ouverte) return;
    listeRef.current?.querySelector('[data-actif="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [actif, ouverte]);

  const role = auth.status === 'auth' ? auth.user.role : null;
  const peutChercherEleves = Boolean(role && can(role, 'eleves.lire'));
  const peutVoirClasses = Boolean(role && can(role, 'classes.lire'));
  const peutModifierClasse = Boolean(role && can(role, 'classes.ecrire'));

  const eleves = useEleves({ page: 1, pageSize: 6, search: terme.length >= 2 ? terme : undefined });
  const classes = useClasses();

  const resultats = useMemo<Resultat[]>(() => {
    if (!role || !ouverte) return [];
    const termeNorm = normaliser(terme);
    const correspond = (...valeurs: Array<string | null | undefined>): boolean =>
      termeNorm === '' || valeurs.some((valeur) => valeur && normaliser(valeur).includes(termeNorm));

    const ecrans: Resultat[] = NAVIGATION.flatMap((groupe) =>
      groupe.items.map((item) => ({ item, groupe: groupe.titre })),
    )
      .filter(({ item }) => (item.permission ? can(role, item.permission) : true))
      .filter(({ item, groupe }) => correspond(item.label, groupe))
      .slice(0, termeNorm === '' ? 8 : 12)
      .map(({ item, groupe }) => ({
        id: `ecran-${item.to}`,
        groupe: 'Écrans',
        label: item.label,
        sousTitre: groupe,
        icone: item.icon,
        action: () => {
          onFermer();
          void navigate({ to: item.to } as never);
        },
      }));

    const listeClasses: Resultat[] =
      peutVoirClasses && termeNorm !== ''
        ? (classes.data?.data ?? [])
            .filter((classe) => correspond(classe.nom, classe.niveau.libelle, classe.serie?.code))
            .slice(0, 5)
            .map((classe) => ({
              id: `classe-${classe.id}`,
              groupe: 'Classes',
              label: classe.nom,
              sousTitre: `${classe.niveau.libelle}${classe.serie ? ` · série ${classe.serie.code}` : ''} · ${classe.effectif} élève${classe.effectif > 1 ? 's' : ''}`,
              icone: Layers,
              action: () => {
                onFermer();
                if (peutModifierClasse) {
                  void navigate({ to: '/classes/$classeId/modifier', params: { classeId: classe.id } } as never);
                } else {
                  void navigate({ to: '/classes' } as never);
                }
              },
            }))
        : [];

    const listeEleves: Resultat[] =
      peutChercherEleves && terme.length >= 2
        ? (eleves.data?.data ?? []).slice(0, 6).map((eleve) => ({
            id: `eleve-${eleve.id}`,
            groupe: 'Élèves',
            label: `${eleve.nom} ${eleve.prenom}`,
            sousTitre: `${eleve.matricule}${eleve.classe ? ` · ${eleve.classe.nom}` : ''}`,
            icone: UserRound,
            action: () => {
              onFermer();
              void navigate({ to: '/eleves/$eleveId', params: { eleveId: eleve.id } } as never);
            },
          }))
        : [];

    return [...ecrans, ...listeClasses, ...listeEleves];
  }, [role, ouverte, terme, classes.data, eleves.data, peutVoirClasses, peutModifierClasse, peutChercherEleves, navigate, onFermer]);

  if (!ouverte) return null;

  const surTouche = (evenement: ReactKeyboardEvent<HTMLInputElement>) => {
    if (evenement.key === 'ArrowDown') {
      evenement.preventDefault();
      setActif((index) => Math.min(index + 1, Math.max(0, resultats.length - 1)));
    } else if (evenement.key === 'ArrowUp') {
      evenement.preventDefault();
      setActif((index) => Math.max(index - 1, 0));
    } else if (evenement.key === 'Enter') {
      evenement.preventDefault();
      resultats[actif]?.action();
    } else if (evenement.key === 'Escape') {
      evenement.preventDefault();
      onFermer();
    } else if (evenement.key === 'Tab') {
      evenement.preventDefault();
    }
  };

  const groupesAffiches = GROUPES.map((groupe) => ({
    groupe,
    items: resultats.filter((resultat) => resultat.groupe === groupe),
  })).filter((bloc) => bloc.items.length > 0);

  return (
    <div
      className="no-print fixed inset-0 z-[70] flex items-start justify-center bg-black/40 px-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Palette de commandes"
      onMouseDown={(evenement) => {
        if (evenement.target === evenement.currentTarget) onFermer();
      }}
    >
      <div className="w-full max-w-[560px] overflow-hidden rounded-xl border border-line bg-surface shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search size={16} className="shrink-0 text-muted" aria-hidden="true" />
          <input
            ref={champRef}
            value={requete}
            onChange={(evenement) => setRequete(evenement.target.value)}
            onKeyDown={surTouche}
            placeholder="Rechercher un élève, une classe, un écran…"
            aria-label="Rechercher"
            autoComplete="off"
            spellCheck={false}
            className="h-12 w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-muted"
          />
          <kbd className="shrink-0 rounded border border-line bg-paper px-1.5 py-0.5 font-mono text-[10px] text-muted">Échap</kbd>
        </div>

        <div ref={listeRef} className="max-h-[52vh] overflow-y-auto py-2">
          {resultats.length === 0 ? (
            <p className="px-4 py-8 text-center text-[13px] text-muted">
              {requete.trim() ? `Aucun résultat pour « ${requete.trim()} ».` : 'Aucun élément accessible.'}
            </p>
          ) : (
            groupesAffiches.map((bloc) => (
              <div key={bloc.groupe} className="mb-1">
                <p className="px-4 pt-2 pb-1 font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                  {bloc.groupe}
                </p>
                {bloc.items.map((item) => {
                  const index = resultats.indexOf(item);
                  const Icone = item.icone;
                  const estActif = index === actif;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-actif={estActif ? 'true' : undefined}
                      onMouseEnter={() => setActif(index)}
                      onClick={item.action}
                      className={cx(
                        'flex w-full items-center gap-3 px-4 py-2 text-left transition-colors',
                        estActif ? 'bg-accent-soft' : 'hover:bg-surface-2',
                      )}
                    >
                      <Icone size={15} className={estActif ? 'shrink-0 text-accent' : 'shrink-0 text-muted'} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium text-ink">{item.label}</span>
                        <span className="block truncate text-[11.5px] text-muted">{item.sousTitre}</span>
                      </span>
                      {estActif ? <CornerDownLeft size={13} className="shrink-0 text-muted" aria-hidden="true" /> : null}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center gap-4 border-t border-line bg-paper/60 px-4 py-2 font-mono text-[10px] text-muted">
          <span>↑ ↓ naviguer</span>
          <span>↵ ouvrir</span>
          <span>Ctrl K basculer</span>
          {!terme && resultats.length > 0 ? (
            <span className="ml-auto inline-flex items-center gap-1">
              <LayoutGrid size={11} aria-hidden="true" /> g puis une lettre pour changer d’écran
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
