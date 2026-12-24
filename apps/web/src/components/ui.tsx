import {
  useEffect,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { Link } from '@tanstack/react-router';
import {
  AlertCircle,
  ChevronLeft,
  Inbox,
  Loader2,
  RefreshCw,
  X,
  type LucideIcon,
} from 'lucide-react';
import { formatDecimal, formatNombre } from '@/lib/format';
import type { RouteApp } from '@/lib/navigation';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export type VarianteBouton = 'primary' | 'secondary' | 'ghost' | 'danger';
export type TailleBouton = 'sm' | 'md';

/** Classes d'un bouton (ou d'un lien stylé en bouton) — partagé avec les liens à paramètres. */
export function classesBouton(variant: VarianteBouton = 'primary', size: TailleBouton = 'md'): string {
  const tailles = {
    sm: 'h-8 px-2.5 text-[12.5px] gap-1.5',
    md: 'h-9 px-3.5 text-[13.5px] gap-2',
  };
  const variantes = {
    primary: 'bg-accent text-accent-fg border border-transparent hover:bg-accent-2',
    secondary: 'bg-surface text-ink border border-line-strong hover:border-ink-2 hover:bg-paper',
    ghost: 'bg-transparent text-ink-2 border border-transparent hover:bg-surface-2 hover:text-ink',
    danger: 'bg-red text-white border border-transparent hover:opacity-90',
  };
  return cx(
    'inline-flex items-center justify-center rounded-md font-medium whitespace-nowrap transition-colors',
    tailles[size],
    variantes[variant],
  );
}

// ─── Bouton ─────────────────────────────────────────────────────────────────

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: VarianteBouton;
  size?: TailleBouton;
  loading?: boolean;
  icon?: LucideIcon;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  children,
  className,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cx(classesBouton(variant, size), 'disabled:cursor-not-allowed disabled:opacity-50', className)}
      {...props}
    >
      {loading ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : Icon ? <Icon size={15} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  icon: Icon,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: LucideIcon }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex h-8 w-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink',
        className,
      )}
      {...props}
    >
      <Icon size={16} aria-hidden="true" />
    </button>
  );
}

/** Lien de navigation qui a l'apparence du bouton principal ou secondaire. */
export function LienBouton({
  to,
  variant = 'primary',
  size = 'md',
  icon: Icon,
  className,
  children,
}: {
  to: RouteApp;
  variant?: Exclude<VarianteBouton, 'danger'>;
  size?: TailleBouton;
  icon?: LucideIcon;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link to={to} className={cx(classesBouton(variant, size), className)}>
      {Icon ? <Icon size={15} aria-hidden="true" /> : null}
      {children}
    </Link>
  );
}

// ─── Champs ─────────────────────────────────────────────────────────────────

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export function Input({ label, error, hint, id, className, ...props }: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className="space-y-1.5">
      {label ? (
        <label htmlFor={inputId} className="block text-[13px] font-medium text-ink-2">
          {label}
        </label>
      ) : null}
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-erreur` : hint ? `${inputId}-aide` : undefined}
        className={cx(
          'h-10 w-full rounded-md border bg-surface px-3 text-sm text-ink placeholder:text-muted/70 transition-colors focus:outline-none focus:ring-2',
          error
            ? 'border-red focus:border-red focus:ring-red/20'
            : 'border-line-strong hover:border-ink-2/60 focus:border-accent focus:ring-accent/25',
          className,
        )}
        {...props}
      />
      {error ? (
        <p id={`${inputId}-erreur`} className="text-[12.5px] text-red">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-aide`} className="text-[12.5px] text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
}

export function Select({ label, id, className, children, ...props }: SelectProps) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <div className="space-y-1.5">
      {label ? (
        <label htmlFor={selectId} className="block text-[13px] font-medium text-ink-2">
          {label}
        </label>
      ) : null}
      <select
        id={selectId}
        className={cx(
          'h-9 w-full rounded-md border border-line-strong bg-surface px-2.5 text-[13px] text-ink transition-colors hover:border-ink-2/60 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25',
          className,
        )}
        {...props}
      >
        {children}
      </select>
    </div>
  );
}

// ─── Carte ──────────────────────────────────────────────────────────────────

export function Card({
  title,
  description,
  actions,
  children,
  className,
  padded = true,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  const aEnTete = title !== undefined || actions !== undefined;
  return (
    <section className={cx('rounded-lg border border-line bg-surface', className)}>
      {aEnTete ? (
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-3">
          <div className="min-w-0">
            {title !== undefined ? <h2 className="text-[13.5px] font-semibold text-ink">{title}</h2> : null}
            {description !== undefined ? <p className="mt-0.5 text-[12px] text-muted">{description}</p> : null}
          </div>
          {actions !== undefined ? <div className="shrink-0">{actions}</div> : null}
        </header>
      ) : null}
      <div className={padded ? 'p-5' : undefined}>{children}</div>
    </section>
  );
}

// ─── Badge ──────────────────────────────────────────────────────────────────

export type Tonalite = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger';

export function Badge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: Tonalite;
  children: ReactNode;
  className?: string;
}) {
  const tons: Record<Tonalite, string> = {
    neutral: 'bg-surface-2 text-ink-2 border-line',
    accent: 'bg-accent-soft text-accent border-transparent',
    ok: 'bg-ok-soft text-ok border-transparent',
    warn: 'bg-amber-soft text-amber border-transparent',
    danger: 'bg-red-soft text-red border-transparent',
  };
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] leading-4 font-medium whitespace-nowrap',
        tons[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Moyenne sur 20 présentée en badge coloré (vert ≥ 10, ambre ≥ 8, rouge en dessous). */
export function BadgeMoyenne({
  valeur,
  className,
  decimales = 2,
}: {
  valeur: number | null;
  className?: string;
  decimales?: number;
}) {
  if (valeur === null) return <span className="text-[12.5px] text-muted">—</span>;
  const ton: Tonalite = valeur >= 10 ? 'ok' : valeur >= 8 ? 'warn' : 'danger';
  return (
    <Badge tone={ton} className={cx('font-mono tabular', className)}>
      {formatDecimal(valeur, decimales)}
    </Badge>
  );
}

// ─── Avatar ─────────────────────────────────────────────────────────────────

export function Avatar({
  prenom,
  nom,
  size = 'md',
  className,
}: {
  prenom: string;
  nom: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const tailles = { sm: 'h-7 w-7 text-[10.5px]', md: 'h-9 w-9 text-xs', lg: 'h-14 w-14 text-lg' };
  const lettres = `${prenom.trim().charAt(0)}${nom.trim().charAt(0)}`.toUpperCase();
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full border border-accent/15 bg-accent-soft font-semibold text-accent',
        tailles[size],
        className,
      )}
    >
      {lettres}
    </span>
  );
}

// ─── En-tête de page ────────────────────────────────────────────────────────

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <p className="font-mono text-[10.5px] tracking-[0.14em] text-accent uppercase">{eyebrow}</p>
        <h1 className="mt-1 text-[25px] leading-tight font-semibold tracking-[-0.02em] text-ink sm:text-[28px]">
          {title}
        </h1>
        {description !== undefined ? (
          <p className="mt-1 max-w-2xl text-[13.5px] text-muted">{description}</p>
        ) : null}
      </div>
      {actions !== undefined ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

// ─── Statistique ────────────────────────────────────────────────────────────

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">{label}</p>
        {Icon ? <Icon size={16} className="shrink-0 text-muted/70" aria-hidden="true" /> : null}
      </div>
      <p className="mt-2 text-[27px] leading-none font-semibold tracking-[-0.02em] text-ink tabular">{value}</p>
      {hint !== undefined ? <p className="mt-2 text-[12px] leading-snug text-muted">{hint}</p> : null}
    </div>
  );
}

// ─── Barre de progression ───────────────────────────────────────────────────

export function ProgressBar({
  valeur,
  max = 100,
  className,
  label,
}: {
  valeur: number;
  max?: number;
  className?: string;
  label?: string;
}) {
  const pourcentage = max > 0 ? Math.max(0, Math.min(100, (valeur / max) * 100)) : 0;
  return (
    <div
      className={cx('h-1.5 w-full overflow-hidden rounded-full bg-surface-2', className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pourcentage)}
      aria-label={label}
    >
      <div className="h-full rounded-full bg-accent" style={{ width: `${pourcentage}%` }} />
    </div>
  );
}

// ─── Tableaux ───────────────────────────────────────────────────────────────

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('overflow-x-auto', className)}>
      <table className="w-full border-collapse text-left text-[13.5px]">{children}</table>
    </div>
  );
}

export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={cx(
        'border-b border-line-strong px-3 py-2 font-mono text-[10.5px] font-medium tracking-[0.1em] whitespace-nowrap text-muted uppercase first:pl-5 last:pr-5',
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <td className={cx('border-b border-line px-3 py-2.5 align-middle first:pl-5 last:pr-5', className)}>
      {children}
    </td>
  );
}

// ─── Pagination ─────────────────────────────────────────────────────────────

export function Pagination({
  page,
  totalPages,
  total,
  onChange,
  unite = 'résultat',
}: {
  page: number;
  totalPages: number;
  total: number;
  onChange: (page: number) => void;
  unite?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-[12.5px] text-muted">
      <span className="tabular">
        {formatNombre(total)} {unite}
        {total > 1 ? 's' : ''} · page {page} sur {Math.max(1, totalPages)}
      </span>
      <div className="flex items-center gap-1.5">
        <Button variant="secondary" size="sm" icon={ChevronLeft} disabled={page <= 1} onClick={() => onChange(page - 1)}>
          Précédent
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onChange(page + 1)}
        >
          Suivant
        </Button>
      </div>
    </div>
  );
}

// ─── États ──────────────────────────────────────────────────────────────────

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded bg-surface-2', className)} aria-hidden="true" />;
}

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-paper text-muted">
        <Icon size={18} aria-hidden="true" />
      </span>
      <p className="mt-3 text-sm font-semibold text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-[13px] text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  message = 'Une erreur est survenue.',
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-red-soft text-red">
        <AlertCircle size={18} aria-hidden="true" />
      </span>
      <p className="mt-3 text-sm font-semibold text-ink">Impossible de charger les données</p>
      <p className="mt-1 max-w-sm text-[13px] text-muted">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" icon={RefreshCw} className="mt-4" onClick={onRetry}>
          Réessayer
        </Button>
      ) : null}
    </div>
  );
}

export function Alert({ children, tone = 'danger' }: { children: ReactNode; tone?: 'danger' | 'warn' }) {
  return (
    <div
      role="alert"
      className={cx(
        'flex items-start gap-2 rounded-md border px-3 py-2 text-[13px] leading-snug',
        tone === 'danger' ? 'border-red/20 bg-red-soft text-red' : 'border-amber/20 bg-amber-soft text-amber',
      )}
    >
      <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

// ─── Fenêtre modale ─────────────────────────────────────────────────────────

export function Modal({
  ouvert,
  onFermer,
  titre,
  description,
  children,
  footer,
  large = false,
}: {
  ouvert: boolean;
  onFermer: () => void;
  titre: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  large?: boolean;
}) {
  useEffect(() => {
    if (!ouvert) return;
    const surTouche = (evenement: KeyboardEvent) => {
      if (evenement.key === 'Escape') onFermer();
    };
    document.addEventListener('keydown', surTouche);
    return () => document.removeEventListener('keydown', surTouche);
  }, [ouvert, onFermer]);

  if (!ouvert) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/45 p-4 pt-[7vh]"
      onMouseDown={(evenement) => {
        if (evenement.target === evenement.currentTarget) onFermer();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titre}
        className={cx(
          'w-full rounded-lg border border-line bg-surface shadow-xl',
          large ? 'max-w-3xl' : 'max-w-lg',
        )}
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-ink">{titre}</h2>
            {description !== undefined ? <p className="mt-0.5 text-[12.5px] text-muted">{description}</p> : null}
          </div>
          <IconButton label="Fermer" icon={X} onClick={onFermer} />
        </header>
        <div className="px-5 py-4">{children}</div>
        {footer !== undefined ? (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>
  );
}
