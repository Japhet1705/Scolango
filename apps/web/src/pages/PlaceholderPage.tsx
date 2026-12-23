import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Compass, type LucideIcon } from 'lucide-react';
import { Badge, Card, PageHeader } from '@/components/ui';

export function PlaceholderPage({
  eyebrow,
  title,
  phase,
  description,
  icon: Icon = Compass,
  points,
  retour = true,
}: {
  eyebrow: string;
  title: string;
  phase: string;
  description: string;
  icon?: LucideIcon;
  points: string[];
  retour?: boolean;
}) {
  return (
    <div>
      <PageHeader eyebrow={eyebrow} title={title} description={description} />

      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <div className="flex items-start gap-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
              <Icon size={19} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="warn">Livraison {phase}</Badge>
                <Badge tone="neutral">Écran en préparation</Badge>
              </div>
              <p className="mt-3 text-[14px] leading-relaxed text-ink-2">
                Cet écran est réservé à la phase <strong className="font-semibold">{phase}</strong> du
                plan de reconstruction. Les données nécessaires sont déjà en base ; il reste à
                construire l’interface et les règles d’écriture.
              </p>
              <ul className="mt-4 space-y-2 border-t border-line pt-4">
                {points.map((point) => (
                  <li key={point} className="flex gap-2.5 text-[13px] leading-snug text-ink-2">
                    <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-5" title="Où en est le projet ?">
          <ol className="space-y-3 text-[13px]">
            <Etape statut="fait">P1 · Socle — connexion, rôles, API, base de données, design system</Etape>
            <Etape statut="fait">P1 · Élèves, classes, utilisateurs, journal d’audit (lecture)</Etape>
            <Etape statut="encours">Phases suivantes — voir les écrans marqués P3, P4, P5 dans le menu</Etape>
          </ol>
          {retour ? (
            <Link
              to="/"
              className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-medium text-accent hover:underline"
            >
              <ArrowLeft size={14} aria-hidden="true" /> Retour au tableau de bord
            </Link>
          ) : null}
        </Card>
      </div>
    </div>
  );
}

function Etape({ statut, children }: { statut: 'fait' | 'encours'; children: ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span
        className={
          statut === 'fait'
            ? 'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg'
            : 'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-line-strong'
        }
        aria-hidden="true"
      >
        {statut === 'fait' ? (
          <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M2.5 6.2 5 8.6l4.5-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : null}
      </span>
      <span className={statut === 'fait' ? 'text-muted' : 'font-medium text-ink'}>{children}</span>
    </li>
  );
}
