import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { fermerToast, souscrireToasts, type ToastItem, type TonToast } from '@/lib/toast';
import { cx } from '@/components/ui';

const ICONES: Record<TonToast, typeof Info> = {
  succes: CheckCircle2,
  erreur: AlertTriangle,
  info: Info,
};

const COULEURS: Record<TonToast, string> = {
  succes: 'text-accent',
  erreur: 'text-red',
  info: 'text-muted',
};

/** Conteneur global des toasts (coin inférieur droit, masqué à l'impression). */
export function Toaster() {
  const [liste, setListe] = useState<ToastItem[]>([]);

  useEffect(() => souscrireToasts(setListe), []);

  if (liste.length === 0) return null;

  return (
    <div
      className="no-print pointer-events-none fixed right-4 bottom-4 z-[90] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
      role="status"
      aria-live="polite"
    >
      {liste.map((item) => {
        const Icone = ICONES[item.ton];
        return (
          <div
            key={item.id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-lg border border-line bg-surface px-3.5 py-3 shadow-lg"
          >
            <Icone size={16} className={cx('mt-0.5 shrink-0', COULEURS[item.ton])} aria-hidden="true" />
            <p className="min-w-0 flex-1 text-[13px] leading-snug text-ink">{item.message}</p>
            <button
              type="button"
              onClick={() => fermerToast(item.id)}
              aria-label="Fermer la notification"
              className="-mt-0.5 -mr-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted hover:bg-surface-2 hover:text-ink"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
