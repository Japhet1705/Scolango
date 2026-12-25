/**
 * Notifications éphémères (toasts) — P6.5, lot 5 (L5.1).
 * Store minimal hors React : `toast()` peut être appelé depuis n'importe quel
 * module (hooks de mutation, gestionnaires d'événements…).
 */

export type TonToast = 'succes' | 'erreur' | 'info';

export interface ToastItem {
  id: number;
  message: string;
  ton: TonToast;
}

let toasts: ToastItem[] = [];
let prochainId = 1;
const ecouteurs = new Set<(liste: ToastItem[]) => void>();

function emettre(): void {
  const instantane = toasts;
  for (const ecouter of ecouteurs) ecouter(instantane);
}

/** Affiche une notification pendant 4 secondes (4 au maximum à l'écran). */
export function toast(message: string, ton: TonToast = 'succes'): void {
  const item: ToastItem = { id: prochainId++, message, ton };
  toasts = [...toasts, item].slice(-4);
  emettre();
  window.setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== item.id);
    emettre();
  }, 4000);
}

export function toastErreur(erreur: unknown, repli = 'Action impossible. Réessayez.'): void {
  const message = erreur instanceof Error && erreur.message ? erreur.message : repli;
  toast(message, 'erreur');
}

export function fermerToast(id: number): void {
  toasts = toasts.filter((t) => t.id !== id);
  emettre();
}

export function souscrireToasts(ecouteur: (liste: ToastItem[]) => void): () => void {
  ecouteurs.add(ecouteur);
  ecouteur(toasts);
  return () => {
    ecouteurs.delete(ecouteur);
  };
}
