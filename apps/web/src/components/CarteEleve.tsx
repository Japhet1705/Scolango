import { GraduationCap } from 'lucide-react';
import { formatDate, initiales } from '@/lib/format';

export interface EleveCarte {
  matricule: string;
  nom: string;
  prenom: string;
  sexe: 'M' | 'F';
  dateNaissance: string;
  classe: { nom: string } | null;
  tuteurTelephone?: string | null;
}

/** Carte scolaire imprimable (format 340 × 214 px, pensée pour 2 cartes par ligne A4). */
export function CarteEleve({
  ecoleNom,
  ecoleVille,
  anneeLibelle,
  dateCartes,
  eleve,
}: {
  ecoleNom: string;
  ecoleVille?: string | null;
  anneeLibelle: string;
  dateCartes?: string | null;
  eleve: EleveCarte;
}) {
  return (
    <article className="carte-scolaire flex h-[214px] w-[340px] shrink-0 flex-col overflow-hidden rounded-xl border border-line-strong bg-surface">
      <header className="flex items-center gap-2.5 bg-accent px-3.5 py-2.5 text-accent-fg">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent-fg/15">
          <GraduationCap size={17} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11.5px] leading-tight font-semibold tracking-wide uppercase">
            {ecoleNom}
          </p>
          <p className="mt-0.5 font-mono text-[9px] tracking-[0.12em] uppercase opacity-80">
            Carte scolaire · {anneeLibelle}
          </p>
        </div>
        <span className="shrink-0 rounded border border-accent-fg/30 px-1.5 py-0.5 font-mono text-[8.5px] tracking-wider uppercase">
          Élève
        </span>
      </header>

      <div className="flex min-h-0 flex-1 gap-3 px-3.5 py-2.5">
        <div className="flex h-[76px] w-[60px] shrink-0 flex-col items-center justify-center rounded-md border border-accent/25 bg-accent-soft">
          <span className="text-[20px] leading-none font-semibold tracking-[-0.02em] text-accent">
            {initiales(eleve.prenom, eleve.nom)}
          </span>
          <span className="mt-1 font-mono text-[8px] tracking-wider text-accent/80 uppercase">Photo</span>
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] leading-tight font-semibold tracking-[-0.02em] text-ink">
            {eleve.prenom} {eleve.nom}
          </p>
          <p className="mt-0.5 font-mono text-[10.5px] tracking-wide text-muted">{eleve.matricule}</p>

          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[10.5px]">
            <div className="min-w-0">
              <dt className="font-mono text-[8px] tracking-[0.1em] text-muted uppercase">Classe</dt>
              <dd className="truncate font-medium text-ink-2">{eleve.classe?.nom ?? '—'}</dd>
            </div>
            <div className="min-w-0">
              <dt className="font-mono text-[8px] tracking-[0.1em] text-muted uppercase">Sexe</dt>
              <dd className="text-ink-2">{eleve.sexe === 'F' ? 'Fille' : 'Garçon'}</dd>
            </div>
            <div className="min-w-0">
              <dt className="font-mono text-[8px] tracking-[0.1em] text-muted uppercase">Né(e) le</dt>
              <dd className="text-ink-2">{formatDate(eleve.dateNaissance)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="font-mono text-[8px] tracking-[0.1em] text-muted uppercase">Tuteur</dt>
              <dd className="truncate font-mono text-ink-2">{eleve.tuteurTelephone || '—'}</dd>
            </div>
          </dl>
        </div>
      </div>

      <footer className="flex items-center justify-between gap-3 border-t border-line px-3.5 py-1.5 text-[9px] text-muted">
        <span className="truncate">
          Année scolaire {anneeLibelle}
          {dateCartes ? ` · Émise le ${formatDate(dateCartes)}` : ''}
          {ecoleVille ? ` · ${ecoleVille}` : ''}
        </span>
        <span className="shrink-0 italic">Le Proviseur</span>
      </footer>
    </article>
  );
}
